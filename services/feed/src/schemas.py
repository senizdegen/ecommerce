import uuid
from decimal import Decimal

from pydantic import BaseModel, ConfigDict

from .timeutils import UTCDateTime


class FeedProductResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uid: uuid.UUID
    name: str
    description: str
    price: Decimal
    available_quantity: int
    image_url: str | None = None
    category_uid: uuid.UUID | None = None
    category_name: str | None = None
    created_at: UTCDateTime


class FeedCategoryResponse(BaseModel):
    uid: uuid.UUID
    name: str
    product_count: int


class ProductSnapshot(BaseModel):
    """Payload of product.created / product.updated events."""

    product_uid: uuid.UUID
    name: str
    description: str
    price: Decimal
    image_url: str | None = None
    category_uid: uuid.UUID | None = None
    category_name: str | None = None
    available_quantity: int | None = None


class StockSnapshot(BaseModel):
    """Payload of inventory.updated events."""

    product_uid: uuid.UUID
    available_quantity: int
