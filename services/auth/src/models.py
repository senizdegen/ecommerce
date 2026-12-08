import uuid
from datetime import datetime

import sqlalchemy.dialects.postgresql as pg
from sqlmodel import Column, Field, SQLModel

from .timeutils import utcnow


class AuthUser(SQLModel, table=True):
    __tablename__ = "auth_users"

    uid: uuid.UUID = Field(
        sa_column=Column(pg.UUID, nullable=False, primary_key=True, default=uuid.uuid4)
    )
    email: str = Field(index=True, nullable=False, unique=True)
    password_hash: str
    is_verified: bool = Field(default=False)
    is_admin: bool = Field(default=False)
    created_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, default=utcnow))
    updated_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, default=utcnow, onupdate=utcnow))
