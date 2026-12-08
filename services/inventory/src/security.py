"""Request authentication shared by every service.

Access tokens are HS256 JWTs issued by the auth service:
    {"sub": <user uid>, "email": ..., "is_admin": bool, "type": "access", "exp": ..., ...}
"""

import secrets
import uuid
from dataclasses import dataclass

import jwt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import settings

_bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class CurrentUser:
    uid: uuid.UUID
    email: str
    is_admin: bool


def unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def decode_token(token: str, expected_type: str) -> dict:
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET,
            algorithms=[settings.JWT_ALGORITHM],
            options={"require": ["exp", "sub"]},
        )
    except jwt.ExpiredSignatureError:
        raise unauthorized("Token has expired")
    except jwt.PyJWTError:
        raise unauthorized("Invalid token")
    if payload.get("type") != expected_type:
        raise unauthorized(f"{expected_type.capitalize()} token required")
    return payload


def user_from_payload(payload: dict) -> CurrentUser:
    try:
        return CurrentUser(
            uid=uuid.UUID(payload["sub"]),
            email=str(payload.get("email", "")),
            is_admin=bool(payload.get("is_admin", False)),
        )
    except (KeyError, ValueError):
        raise unauthorized("Invalid token")


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
) -> CurrentUser:
    if credentials is None:
        raise unauthorized("Not authenticated")
    return user_from_payload(decode_token(credentials.credentials, "access"))


async def require_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if not user.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access required")
    return user


async def require_internal(x_internal_token: str | None = Header(default=None)) -> None:
    """Guards service-to-service endpoints with a shared secret header."""
    if not secrets.compare_digest(x_internal_token or "", settings.INTERNAL_API_KEY):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Internal endpoint")
