import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .timeutils import UTCDateTime


class UserProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uid: uuid.UUID
    email: str
    first_name: str
    last_name: str
    is_verified: bool
    is_admin: bool
    created_at: UTCDateTime
    updated_at: UTCDateTime


class ProfileUpdate(BaseModel):
    """Profile fields owned by this service. Email and role live in the auth service."""

    first_name: str | None = Field(default=None, min_length=1, max_length=50)
    last_name: str | None = Field(default=None, min_length=1, max_length=50)

    @field_validator("first_name", "last_name")
    @classmethod
    def _strip(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Must not be blank")
        return value
