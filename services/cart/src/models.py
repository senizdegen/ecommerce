import uuid
from datetime import datetime

import sqlalchemy.dialects.postgresql as pg
from sqlalchemy import UniqueConstraint
from sqlmodel import Column, Field, SQLModel

from .timeutils import utcnow


class Cart(SQLModel, table=True):
    __tablename__ = "carts"

    uid: uuid.UUID = Field(
        sa_column=Column(pg.UUID, primary_key=True, nullable=False, default=uuid.uuid4)
    )
    user_uid: uuid.UUID = Field(sa_column=Column(pg.UUID, nullable=False, unique=True, index=True))
    created_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, nullable=False, default=utcnow))
    updated_at: datetime = Field(
        sa_column=Column(pg.TIMESTAMP, nullable=False, default=utcnow, onupdate=utcnow)
    )


class CartItem(SQLModel, table=True):
    __tablename__ = "cart_items"
    __table_args__ = (
        UniqueConstraint("cart_uid", "product_uid", name="uq_cart_items_cart_product"),
    )

    uid: uuid.UUID = Field(
        sa_column=Column(pg.UUID, primary_key=True, nullable=False, default=uuid.uuid4)
    )
    cart_uid: uuid.UUID = Field(sa_column=Column(pg.UUID, nullable=False, index=True))
    product_uid: uuid.UUID = Field(sa_column=Column(pg.UUID, nullable=False, index=True))
    quantity: int = Field(sa_column=Column(pg.INTEGER, nullable=False))
    created_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, nullable=False, default=utcnow))
    updated_at: datetime = Field(
        sa_column=Column(pg.TIMESTAMP, nullable=False, default=utcnow, onupdate=utcnow)
    )
