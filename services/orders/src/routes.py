import uuid

from fastapi import APIRouter, Depends, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlmodel.ext.asyncio.session import AsyncSession

from .clients import CartClient, InventoryClient, ProductClient
from .config import settings
from .database import get_session
from .models import OrderStatus
from .schemas import OrderWithItemsResponse, StatusUpdateRequest
from .security import CurrentUser, get_current_user, require_admin
from .service import OrderService

_bearer = HTTPBearer(auto_error=False)

# Admin routes are registered first so "/admin" is never parsed as an order id.
admin_router = APIRouter(prefix="/admin")
router = APIRouter()


def get_service(request: Request, session: AsyncSession = Depends(get_session)) -> OrderService:
    http = request.app.state.http
    return OrderService(
        session,
        CartClient(http, settings.CART_SERVICE_URL),
        ProductClient(http, settings.PRODUCT_SERVICE_URL),
        InventoryClient(http, settings.INVENTORY_SERVICE_URL, settings.INTERNAL_API_KEY),
    )


@admin_router.get("", response_model=list[OrderWithItemsResponse])
async def list_all_orders(
    status_filter: OrderStatus | None = None,
    _: CurrentUser = Depends(require_admin),
    service: OrderService = Depends(get_service),
):
    return await service.list_orders(status_filter=status_filter)


@admin_router.get("/{order_uid}", response_model=OrderWithItemsResponse)
async def get_any_order(
    order_uid: uuid.UUID,
    _: CurrentUser = Depends(require_admin),
    service: OrderService = Depends(get_service),
):
    return await service.get_order(order_uid)


@admin_router.patch("/{order_uid}/status", response_model=OrderWithItemsResponse)
async def update_order_status(
    order_uid: uuid.UUID,
    data: StatusUpdateRequest,
    _: CurrentUser = Depends(require_admin),
    service: OrderService = Depends(get_service),
):
    return await service.change_status(order_uid, data.status)


@router.post("/checkout", response_model=OrderWithItemsResponse, status_code=status.HTTP_201_CREATED)
async def checkout(
    current: CurrentUser = Depends(get_current_user),
    credentials: HTTPAuthorizationCredentials = Depends(_bearer),
    service: OrderService = Depends(get_service),
):
    # The cart service is called on the user's behalf with the same token.
    return await service.checkout(current.uid, credentials.credentials)


@router.get("/", response_model=list[OrderWithItemsResponse])
async def list_my_orders(
    current: CurrentUser = Depends(get_current_user),
    service: OrderService = Depends(get_service),
):
    return await service.list_orders(user_uid=current.uid)


@router.get("/{order_uid}", response_model=OrderWithItemsResponse)
async def get_my_order(
    order_uid: uuid.UUID,
    current: CurrentUser = Depends(get_current_user),
    service: OrderService = Depends(get_service),
):
    return await service.get_order(order_uid, current.uid)


@router.post("/{order_uid}/cancel", response_model=OrderWithItemsResponse)
async def cancel_my_order(
    order_uid: uuid.UUID,
    current: CurrentUser = Depends(get_current_user),
    service: OrderService = Depends(get_service),
):
    return await service.cancel_own_order(order_uid, current.uid)
