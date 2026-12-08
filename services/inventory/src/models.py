import uuid
from datetime import datetime

import sqlalchemy.dialects.postgresql as pg
from sqlalchemy import CheckConstraint
from sqlmodel import Column, Field, SQLModel

from .timeutils import utcnow


class Inventory(SQLModel, table=True):
    __tablename__ = "inventory"
    __table_args__ = (
        CheckConstraint("available_quantity >= 0", name="check_available_non_negative"),
        CheckConstraint("reserved_quantity >= 0", name="check_reserved_non_negative"),
    )

    product_uid: uuid.UUID = Field(
        sa_column=Column(pg.UUID(as_uuid=True), primary_key=True, nullable=False)
    )
    # Units that can still be sold.
    available_quantity: int = Field(sa_column=Column(pg.INTEGER, nullable=False, default=0))
    # Units held by PENDING orders (moved out of available, not yet sold).
    reserved_quantity: int = Field(sa_column=Column(pg.INTEGER, nullable=False, default=0))
    created_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, default=utcnow))
    updated_at: datetime = Field(sa_column=Column(pg.TIMESTAMP, default=utcnow, onupdate=utcnow))
