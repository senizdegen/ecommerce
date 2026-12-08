import uuid
from decimal import Decimal

from pydantic import BaseModel, ConfigDict

from .models import OrderStatus
from .timeutils import UTCDateTime


class OrderItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uid: uuid.UUID
    order_uid: uuid.UUID
    product_uid: uuid.UUID
    product_name: str
    quantity: int
    price_snapshot: Decimal
    created_at: UTCDateTime


class OrderResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uid: uuid.UUID
    user_uid: uuid.UUID
    status: OrderStatus
    total_amount: Decimal
    created_at: UTCDateTime
    updated_at: UTCDateTime


class OrderWithItemsResponse(BaseModel):
    order: OrderResponse
    items: list[OrderItemResponse]


class StatusUpdateRequest(BaseModel):
    status: OrderStatus
