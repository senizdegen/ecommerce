import uuid
from datetime import datetime

import sqlalchemy.dialects.postgresql as pg
from sqlmodel import Column, Field, SQLModel

from .timeutils import utcnow


class UserProfile(SQLModel, table=True):
    __tablename__ = "user_profiles"

    uid: uuid.UUID = Field(sa_column=Column(pg.UUID, nullable=False, primary_key=True))
    first_name: str
    last_name: str
    email: str
    is_verified: bool = Field(default=False)
    is_admin: bool = Field(default=False)
    created_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, default=utcnow))
    updated_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, default=utcnow, onupdate=utcnow))
