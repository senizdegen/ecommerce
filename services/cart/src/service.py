import uuid
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from .clients import InventoryClient
from .models import Cart, CartItem
from .schemas import MAX_LINE_QUANTITY
from .timeutils import utcnow


def not_enough_stock(available: int) -> HTTPException:
    detail = "This product is out of stock" if available <= 0 else f"Only {available} left in stock"
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


class CartService:
    def __init__(self, session: AsyncSession, inventory: InventoryClient | None = None) -> None:
        self.session = session
        self.inventory = inventory

    async def get_or_create_cart(self, user_uid: uuid.UUID) -> Cart:
        # Race-safe: concurrent first requests both insert, only one row survives.
        await self.session.exec(
            insert(Cart)
            .values(uid=uuid.uuid4(), user_uid=user_uid, created_at=utcnow(), updated_at=utcnow())
            .on_conflict_do_nothing(index_elements=["user_uid"])
        )
        await self.session.commit()
        return (await self.session.exec(select(Cart).where(Cart.user_uid == user_uid))).one()

    async def get_cart(self, user_uid: uuid.UUID) -> dict[str, Any]:
        cart = await self.get_or_create_cart(user_uid)
        statement = select(CartItem).where(CartItem.cart_uid == cart.uid).order_by(CartItem.created_at)
        items = (await self.session.exec(statement)).all()
        return {"cart": cart, "items": items}

    async def _get_item(self, user_uid: uuid.UUID, item_uid: uuid.UUID) -> CartItem:
        statement = (
            select(CartItem)
            .join(Cart, Cart.uid == CartItem.cart_uid)
            .where(CartItem.uid == item_uid, Cart.user_uid == user_uid)
        )
        item = (await self.session.exec(statement)).first()
        if item is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cart item not found")
        return item

    async def add_item(self, user_uid: uuid.UUID, product_uid: uuid.UUID, quantity: int) -> CartItem:
        cart = await self.get_or_create_cart(user_uid)
        existing = (
            await self.session.exec(
                select(CartItem).where(CartItem.cart_uid == cart.uid, CartItem.product_uid == product_uid)
            )
        ).first()
        total = quantity + (existing.quantity if existing else 0)
        if total > MAX_LINE_QUANTITY:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"At most {MAX_LINE_QUANTITY} units per product",
            )
        available = await self.inventory.available_quantity(product_uid)
        if total > available:
            raise not_enough_stock(available)

        now = utcnow()
        statement = (
            insert(CartItem)
            .values(
                uid=uuid.uuid4(),
                cart_uid=cart.uid,
                product_uid=product_uid,
                quantity=total,
                created_at=now,
                updated_at=now,
            )
            .on_conflict_do_update(
                constraint="uq_cart_items_cart_product",
                set_={"quantity": total, "updated_at": now},
            )
            .returning(CartItem.uid)
        )
        item_uid = (await self.session.exec(statement)).scalar_one()
        await self.session.commit()
        return await self.session.get(CartItem, item_uid, populate_existing=True)

    async def update_item(self, user_uid: uuid.UUID, item_uid: uuid.UUID, quantity: int) -> CartItem:
        item = await self._get_item(user_uid, item_uid)
        if quantity > item.quantity:  # decreasing never needs a stock check
            available = await self.inventory.available_quantity(item.product_uid)
            if quantity > available:
                raise not_enough_stock(available)
        item.quantity = quantity
        await self.session.commit()
        await self.session.refresh(item)
        return item

    async def remove_item(self, user_uid: uuid.UUID, item_uid: uuid.UUID) -> None:
        item = await self._get_item(user_uid, item_uid)
        await self.session.delete(item)
        await self.session.commit()

    async def clear(self, user_uid: uuid.UUID) -> None:
        cart = (await self.session.exec(select(Cart).where(Cart.user_uid == user_uid))).first()
        if cart is None:
            return
        await self.session.exec(delete(CartItem).where(CartItem.cart_uid == cart.uid))
        await self.session.commit()

    async def on_product_deleted(self, data: dict[str, Any]) -> None:
        product_uid = uuid.UUID(data["product_uid"])
        await self.session.exec(delete(CartItem).where(CartItem.product_uid == product_uid))
        await self.session.commit()
