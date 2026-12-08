import uuid
from datetime import datetime, timedelta, timezone

import jwt

from .config import settings
from .models import AuthUser


def _encode(user: AuthUser, token_type: str, ttl: timedelta) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.uid),
        "email": user.email,
        "is_admin": user.is_admin,
        "type": token_type,
        "iat": now,
        "exp": now + ttl,
        "jti": str(uuid.uuid4()),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def create_access_token(user: AuthUser) -> str:
    return _encode(user, "access", timedelta(minutes=settings.ACCESS_TOKEN_TTL_MINUTES))


def create_refresh_token(user: AuthUser) -> str:
    return _encode(user, "refresh", timedelta(days=settings.REFRESH_TOKEN_TTL_DAYS))
