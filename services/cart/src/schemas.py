import uuid

from pydantic import BaseModel, ConfigDict, Field

from .timeutils import UTCDateTime

MAX_LINE_QUANTITY = 1000


class CartItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uid: uuid.UUID
    cart_uid: uuid.UUID
    product_uid: uuid.UUID
    quantity: int
    created_at: UTCDateTime
    updated_at: UTCDateTime


class CartResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    uid: uuid.UUID
    user_uid: uuid.UUID
    created_at: UTCDateTime
    updated_at: UTCDateTime


class CartWithItemsResponse(BaseModel):
    cart: CartResponse
    items: list[CartItemResponse]


class AddToCartRequest(BaseModel):
    product_uid: uuid.UUID
    quantity: int = Field(default=1, gt=0, le=MAX_LINE_QUANTITY)


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(gt=0, le=MAX_LINE_QUANTITY)
