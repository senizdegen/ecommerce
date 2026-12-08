import uuid

from pydantic import BaseModel, ConfigDict, Field

from .timeutils import UTCDateTime


class InventoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    product_uid: uuid.UUID
    available_quantity: int
    reserved_quantity: int
    updated_at: UTCDateTime


class StockItem(BaseModel):
    product_uid: uuid.UUID
    quantity: int = Field(gt=0, le=1_000_000)


class StockBatch(BaseModel):
    items: list[StockItem] = Field(min_length=1, max_length=200)


class StockSet(BaseModel):
    available_quantity: int = Field(ge=0, le=1_000_000)
