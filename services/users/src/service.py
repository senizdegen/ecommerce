import uuid
from typing import Any

from fastapi import HTTPException, status
from sqlmodel import desc, select
from sqlmodel.ext.asyncio.session import AsyncSession

from .models import UserProfile
from .schemas import ProfileUpdate


class UserService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_profiles(self) -> list[UserProfile]:
        statement = select(UserProfile).order_by(desc(UserProfile.created_at))
        return list((await self.session.exec(statement)).all())

    async def get(self, uid: uuid.UUID) -> UserProfile | None:
        return await self.session.get(UserProfile, uid)

    async def get_or_404(self, uid: uuid.UUID) -> UserProfile:
        profile = await self.get(uid)
        if profile is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User profile not found")
        return profile

    async def update(self, profile: UserProfile, data: ProfileUpdate) -> UserProfile:
        for field, value in data.model_dump(exclude_none=True).items():
            setattr(profile, field, value)
        await self.session.commit()
        await self.session.refresh(profile)
        return profile

    # ----- event handlers (auth service is the source of truth for accounts) -----

    async def on_user_created(self, data: dict[str, Any]) -> None:
        uid = uuid.UUID(data["uid"])
        if await self.get(uid) is not None:
            return  # duplicate delivery
        self.session.add(
            UserProfile(
                uid=uid,
                first_name=data["first_name"],
                last_name=data["last_name"],
                email=data["email"],
                is_admin=bool(data.get("is_admin", False)),
            )
        )
        await self.session.commit()

    async def on_user_updated(self, data: dict[str, Any]) -> None:
        profile = await self.get(uuid.UUID(data["uid"]))
        if profile is None:
            return
        if data.get("email") is not None:
            profile.email = data["email"]
        if data.get("is_admin") is not None:
            profile.is_admin = bool(data["is_admin"])
        await self.session.commit()

    async def on_user_deleted(self, data: dict[str, Any]) -> None:
        profile = await self.get(uuid.UUID(data["uid"]))
        if profile is not None:
            await self.session.delete(profile)
            await self.session.commit()
