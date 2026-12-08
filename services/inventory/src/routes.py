import uuid

from fastapi import APIRouter, Depends, Request, Response, status
from sqlmodel.ext.asyncio.session import AsyncSession

from .database import get_session
from .schemas import InventoryResponse, StockBatch, StockSet
from .security import CurrentUser, require_admin, require_internal
from .service import InventoryService

router = APIRouter()
internal = APIRouter(dependencies=[Depends(require_internal)])


def get_service(request: Request, session: AsyncSession = Depends(get_session)) -> InventoryService:
    return InventoryService(session, request.app.state.events)


@router.get("/{product_uid}", response_model=InventoryResponse)
async def get_inventory(product_uid: uuid.UUID, service: InventoryService = Depends(get_service)):
    return await service.get_or_404(product_uid)


@router.put("/{product_uid}/stock", response_model=InventoryResponse)
async def set_stock(
    product_uid: uuid.UUID,
    data: StockSet,
    _: CurrentUser = Depends(require_admin),
    service: InventoryService = Depends(get_service),
):
    return await service.set_available(product_uid, data.available_quantity)


@router.post("/admin/resync")
async def resync(
    _: CurrentUser = Depends(require_admin),
    service: InventoryService = Depends(get_service),
):
    return {"republished": await service.resync()}


# Service-to-service endpoints (orders service), guarded by X-Internal-Token.

@internal.post("/reserve", status_code=status.HTTP_204_NO_CONTENT)
async def reserve(data: StockBatch, service: InventoryService = Depends(get_service)):
    await service.reserve(data.items)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@internal.post("/release", status_code=status.HTTP_204_NO_CONTENT)
async def release(data: StockBatch, service: InventoryService = Depends(get_service)):
    await service.release(data.items)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@internal.post("/confirm", status_code=status.HTTP_204_NO_CONTENT)
async def confirm(data: StockBatch, service: InventoryService = Depends(get_service)):
    await service.confirm(data.items)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@internal.post("/restock", status_code=status.HTTP_204_NO_CONTENT)
async def restock(data: StockBatch, service: InventoryService = Depends(get_service)):
    await service.restock(data.items)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
