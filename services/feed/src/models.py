import uuid
from datetime import datetime
from decimal import Decimal

import sqlalchemy.dialects.postgresql as pg
from sqlmodel import Column, Field, SQLModel

from .timeutils import utcnow


class FeedProduct(SQLModel, table=True):
    """Denormalized, read-optimized product view (products + category + stock)."""

    __tablename__ = "feed_products"

    uid: uuid.UUID = Field(sa_column=Column(pg.UUID, nullable=False, primary_key=True))
    name: str
    description: str
    price: Decimal = Field(sa_column=Column(pg.NUMERIC(10, 2), nullable=False))
    available_quantity: int
    image_url: str | None = Field(default=None, sa_column=Column(pg.VARCHAR, nullable=True))
    category_uid: uuid.UUID | None = Field(default=None, sa_column=Column(pg.UUID, nullable=True))
    category_name: str | None = Field(default=None, sa_column=Column(pg.VARCHAR, nullable=True))
    created_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, default=utcnow))
    updated_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, default=utcnow, onupdate=utcnow))
