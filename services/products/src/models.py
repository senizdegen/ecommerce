import uuid
from datetime import datetime
from decimal import Decimal
from typing import Optional

import sqlalchemy.dialects.postgresql as pg
from sqlalchemy import ForeignKey
from sqlmodel import Column, Field, Relationship, SQLModel

from .timeutils import utcnow


class Category(SQLModel, table=True):
    __tablename__ = "categories"

    uid: uuid.UUID = Field(
        sa_column=Column(pg.UUID, nullable=False, primary_key=True, default=uuid.uuid4)
    )
    name: str = Field(sa_column=Column(pg.VARCHAR, nullable=False, unique=True))
    description: str | None = Field(default=None, sa_column=Column(pg.VARCHAR, nullable=True))

    products: list["Product"] = Relationship(back_populates="category")


class Product(SQLModel, table=True):
    __tablename__ = "products"

    uid: uuid.UUID = Field(
        sa_column=Column(pg.UUID, nullable=False, primary_key=True, default=uuid.uuid4)
    )
    name: str
    description: str
    price: Decimal = Field(sa_column=Column(pg.NUMERIC(10, 2), nullable=False))
    image_url: str | None = Field(default=None, sa_column=Column(pg.VARCHAR, nullable=True))
    category_uid: uuid.UUID | None = Field(
        default=None,
        sa_column=Column(pg.UUID, ForeignKey("categories.uid"), nullable=True),
    )
    category: Optional[Category] = Relationship(
        back_populates="products",
        sa_relationship_kwargs={"lazy": "selectin"},
    )
    created_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, default=utcnow))
    updated_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, default=utcnow, onupdate=utcnow))
