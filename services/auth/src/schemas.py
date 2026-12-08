import uuid

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from .timeutils import UTCDateTime

# bcrypt only looks at the first 72 bytes of a password.
_MAX_PASSWORD_BYTES = 72


def _check_password(value: str) -> str:
    if len(value.encode()) > _MAX_PASSWORD_BYTES:
        raise ValueError(f"Password must be at most {_MAX_PASSWORD_BYTES} bytes")
    return value


class SignupRequest(BaseModel):
    first_name: str = Field(min_length=1, max_length=50)
    last_name: str = Field(min_length=1, max_length=50)
    email: EmailStr
    password: str = Field(min_length=6)

    _validate_password = field_validator("password")(_check_password)

    @field_validator("first_name", "last_name")
    @classmethod
    def _strip(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Must not be blank")
        return value


class LoginRequest(BaseModel):
    # Plain string: accounts are looked up, not created, so any stored email must work.
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class RefreshRequest(BaseModel):
    refresh_token: str


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=6)

    _validate_password = field_validator("new_password")(_check_password)


class AdminUserUpdate(BaseModel):
    """Fields of an account an admin may change."""

    email: EmailStr | None = None
    is_admin: bool | None = None


class AccountResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uid: uuid.UUID
    email: str
    is_verified: bool
    is_admin: bool
    created_at: UTCDateTime
    updated_at: UTCDateTime


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: AccountResponse
