import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum

import sqlalchemy.dialects.postgresql as pg
from sqlmodel import Column, Field, SQLModel

from .timeutils import utcnow


class OrderStatus(StrEnum):
    PENDING = "PENDING"      # stock reserved, awaiting payment
    PAID = "PAID"            # stock sold
    SHIPPED = "SHIPPED"
    DELIVERED = "DELIVERED"
    CANCELLED = "CANCELLED"


# Allowed status changes. Inventory side effects are applied in OrderService.
TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    OrderStatus.PENDING: {OrderStatus.PAID, OrderStatus.CANCELLED},
    OrderStatus.PAID: {OrderStatus.SHIPPED, OrderStatus.CANCELLED},
    OrderStatus.SHIPPED: {OrderStatus.DELIVERED},
    OrderStatus.DELIVERED: set(),
    OrderStatus.CANCELLED: set(),
}


class Order(SQLModel, table=True):
    __tablename__ = "orders"

    uid: uuid.UUID = Field(
        sa_column=Column(pg.UUID, primary_key=True, nullable=False, default=uuid.uuid4)
    )
    user_uid: uuid.UUID = Field(sa_column=Column(pg.UUID, nullable=False, index=True))
    status: str = Field(
        sa_column=Column(pg.VARCHAR, nullable=False, default=OrderStatus.PENDING.value)
    )
    total_amount: Decimal = Field(sa_column=Column(pg.NUMERIC(10, 2), nullable=False, default=0))
    created_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, nullable=False, default=utcnow))
    updated_at: datetime = Field(
        sa_column=Column(pg.TIMESTAMP, nullable=False, default=utcnow, onupdate=utcnow)
    )


class OrderItem(SQLModel, table=True):
    __tablename__ = "order_items"

    uid: uuid.UUID = Field(
        sa_column=Column(pg.UUID, primary_key=True, nullable=False, default=uuid.uuid4)
    )
    order_uid: uuid.UUID = Field(sa_column=Column(pg.UUID, nullable=False, index=True))
    product_uid: uuid.UUID = Field(sa_column=Column(pg.UUID, nullable=False, index=True))
    product_name: str = Field(sa_column=Column(pg.VARCHAR, nullable=False, default=""))
    quantity: int = Field(sa_column=Column(pg.INTEGER, nullable=False))
    price_snapshot: Decimal = Field(sa_column=Column(pg.NUMERIC(10, 2), nullable=False))
    created_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, nullable=False, default=utcnow))
