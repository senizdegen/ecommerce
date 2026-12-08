import uuid

from fastapi import APIRouter, Depends, Request, Response, status
from sqlmodel.ext.asyncio.session import AsyncSession

from .clients import InventoryClient
from .config import settings
from .database import get_session
from .schemas import AddToCartRequest, CartItemResponse, CartWithItemsResponse, UpdateCartItemRequest
from .security import CurrentUser, get_current_user
from .service import CartService

router = APIRouter()


def get_service(request: Request, session: AsyncSession = Depends(get_session)) -> CartService:
    inventory = InventoryClient(request.app.state.http, settings.INVENTORY_SERVICE_URL)
    return CartService(session, inventory)


@router.get("/me", response_model=CartWithItemsResponse)
async def get_my_cart(
    current: CurrentUser = Depends(get_current_user),
    service: CartService = Depends(get_service),
):
    return await service.get_cart(current.uid)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def clear_my_cart(
    current: CurrentUser = Depends(get_current_user),
    service: CartService = Depends(get_service),
):
    await service.clear(current.uid)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/items", response_model=CartItemResponse, status_code=status.HTTP_201_CREATED)
async def add_to_cart(
    data: AddToCartRequest,
    current: CurrentUser = Depends(get_current_user),
    service: CartService = Depends(get_service),
):
    return await service.add_item(current.uid, data.product_uid, data.quantity)


@router.patch("/items/{item_uid}", response_model=CartItemResponse)
async def update_cart_item(
    item_uid: uuid.UUID,
    data: UpdateCartItemRequest,
    current: CurrentUser = Depends(get_current_user),
    service: CartService = Depends(get_service),
):
    return await service.update_item(current.uid, item_uid, data.quantity)


@router.delete("/items/{item_uid}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_cart_item(
    item_uid: uuid.UUID,
    current: CurrentUser = Depends(get_current_user),
    service: CartService = Depends(get_service),
):
    await service.remove_item(current.uid, item_uid)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
