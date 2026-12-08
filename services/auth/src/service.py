import logging
import uuid

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from .messaging import EventPublisher
from .models import AuthUser
from .passwords import hash_password, verify_password
from .schemas import AdminUserUpdate, SignupRequest

logger = logging.getLogger(__name__)


def normalize_email(email: str) -> str:
    return email.strip().lower()


class AuthService:
    def __init__(self, session: AsyncSession, events: EventPublisher) -> None:
        self.session = session
        self.events = events

    async def get_by_email(self, email: str) -> AuthUser | None:
        statement = select(AuthUser).where(func.lower(AuthUser.email) == normalize_email(email))
        return (await self.session.exec(statement)).first()

    async def get_by_uid(self, uid: uuid.UUID) -> AuthUser | None:
        return await self.session.get(AuthUser, uid)

    async def get_or_404(self, uid: uuid.UUID) -> AuthUser:
        user = await self.get_by_uid(uid)
        if user is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        return user

    async def _ensure_email_free(self, email: str, exclude_uid: uuid.UUID | None = None) -> None:
        existing = await self.get_by_email(email)
        if existing is not None and existing.uid != exclude_uid:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A user with this email already exists",
            )

    async def register(
        self,
        data: SignupRequest,
        *,
        is_admin: bool = False,
    ) -> AuthUser:
        await self._ensure_email_free(data.email)
        user = AuthUser(
            email=normalize_email(data.email),
            password_hash=hash_password(data.password),
            is_admin=is_admin,
        )
        self.session.add(user)
        await self.session.commit()
        await self.session.refresh(user)

        try:
            await self.events.publish(
                "user.created",
                {
                    "uid": str(user.uid),
                    "email": user.email,
                    "first_name": data.first_name,
                    "last_name": data.last_name,
                    "is_admin": user.is_admin,
                },
            )
        except Exception:
            # Without the event the user would have no profile: undo the signup.
            logger.exception("Could not publish user.created; rolling back signup")
            await self.session.delete(user)
            await self.session.commit()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Registration is temporarily unavailable, please try again",
            )
        return user

    async def authenticate(self, email: str, password: str) -> AuthUser:
        user = await self.get_by_email(email)
        if user is None or not verify_password(password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
            )
        return user

    async def change_password(self, user: AuthUser, current: str, new: str) -> None:
        if not verify_password(current, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect",
            )
        user.password_hash = hash_password(new)
        await self.session.commit()

    async def admin_update(self, user: AuthUser, data: AdminUserUpdate) -> AuthUser:
        if data.email is not None:
            await self._ensure_email_free(data.email, exclude_uid=user.uid)
            user.email = normalize_email(data.email)
        if data.is_admin is not None:
            user.is_admin = data.is_admin
        await self.session.commit()
        await self.session.refresh(user)
        await self.events.publish(
            "user.updated",
            {"uid": str(user.uid), "email": user.email, "is_admin": user.is_admin},
        )
        return user

    async def delete(self, user: AuthUser) -> None:
        uid = str(user.uid)
        await self.session.delete(user)
        await self.session.commit()
        await self.events.publish("user.deleted", {"uid": uid})
