import asyncio
import logging
import uuid
from decimal import Decimal
from typing import Any

from fastapi import HTTPException, status
from sqlmodel import desc, select
from sqlmodel.ext.asyncio.session import AsyncSession

from .clients import CartClient, InventoryClient, InventoryError, ProductClient
from .models import TRANSITIONS, Order, OrderItem, OrderStatus

logger = logging.getLogger(__name__)

CENT = Decimal("0.01")


class OrderService:
    def __init__(
        self,
        session: AsyncSession,
        cart: CartClient,
        products: ProductClient,
        inventory: InventoryClient,
    ) -> None:
        self.session = session
        self.cart = cart
        self.products = products
        self.inventory = inventory

    # ------------------------------- reading -------------------------------

    async def _with_items(self, orders: list[Order]) -> list[dict[str, Any]]:
        if not orders:
            return []
        statement = (
            select(OrderItem)
            .where(OrderItem.order_uid.in_([order.uid for order in orders]))
            .order_by(OrderItem.created_at)
        )
        items_by_order: dict[uuid.UUID, list[OrderItem]] = {order.uid: [] for order in orders}
        for item in (await self.session.exec(statement)).all():
            items_by_order[item.order_uid].append(item)
        return [{"order": order, "items": items_by_order[order.uid]} for order in orders]

    async def list_orders(
        self,
        user_uid: uuid.UUID | None = None,
        status_filter: OrderStatus | None = None,
    ) -> list[dict[str, Any]]:
        statement = select(Order).order_by(desc(Order.created_at))
        if user_uid is not None:
            statement = statement.where(Order.user_uid == user_uid)
        if status_filter is not None:
            statement = statement.where(Order.status == status_filter.value)
        return await self._with_items(list((await self.session.exec(statement)).all()))

    async def _get_order(
        self, order_uid: uuid.UUID, user_uid: uuid.UUID | None, *, lock: bool = False
    ) -> Order:
        statement = select(Order).where(Order.uid == order_uid)
        if user_uid is not None:
            statement = statement.where(Order.user_uid == user_uid)
        if lock:
            statement = statement.with_for_update()
        order = (await self.session.exec(statement)).first()
        if order is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found")
        return order

    async def get_order(self, order_uid: uuid.UUID, user_uid: uuid.UUID | None = None) -> dict[str, Any]:
        return (await self._with_items([await self._get_order(order_uid, user_uid)]))[0]

    # ------------------------------- checkout -------------------------------

    async def checkout(self, user_uid: uuid.UUID, access_token: str) -> dict[str, Any]:
        cart_items = await self.cart.get_items(access_token)
        if not cart_items:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Your cart is empty")

        lines = [(uuid.UUID(item["product_uid"]), int(item["quantity"])) for item in cart_items]
        products = await asyncio.gather(*(self.products.get(uid) for uid, _ in lines))
        names = {uid: product["name"] for (uid, _), product in zip(lines, products) if product}

        missing = [uid for (uid, _), product in zip(lines, products) if product is None]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Some products in your cart are no longer available. Please review your cart.",
            )

        try:
            await self.inventory.reserve(lines)
        except InventoryError as error:
            raise self._stock_error(error, names)

        try:
            # Explicit uid: column defaults only apply at INSERT, but the items need it now.
            order = Order(
                uid=uuid.uuid4(),
                user_uid=user_uid,
                status=OrderStatus.PENDING.value,
                total_amount=Decimal("0"),
            )
            self.session.add(order)
            total = Decimal("0")
            items = []
            for (product_uid, quantity), product in zip(lines, products):
                price = Decimal(str(product["price"])).quantize(CENT)
                total += price * quantity
                items.append(
                    OrderItem(
                        order_uid=order.uid,
                        product_uid=product_uid,
                        product_name=product["name"],
                        quantity=quantity,
                        price_snapshot=price,
                    )
                )
            order.total_amount = total.quantize(CENT)
            self.session.add_all(items)
            await self.session.commit()
        except Exception:
            await self.session.rollback()
            await self._safe_release(lines)
            raise

        # The order exists now; a failure to empty the cart must not fail the checkout.
        try:
            await self.cart.clear(access_token)
        except Exception:
            logger.warning("Order %s placed but cart could not be cleared", order.uid, exc_info=True)

        return await self.get_order(order.uid)

    async def _safe_release(self, lines: list[tuple[uuid.UUID, int]]) -> None:
        try:
            await self.inventory.release(lines)
        except Exception:
            logger.exception("Could not release reserved stock %s", lines)

    @staticmethod
    def _stock_error(error: InventoryError, names: dict[uuid.UUID, str]) -> HTTPException:
        affected = [names.get(uuid.UUID(uid), "a product") for uid in error.product_uids]
        if error.status_code == status.HTTP_409_CONFLICT:
            detail = f"Not enough stock for: {', '.join(affected)}" if affected else error.message
        else:
            detail = "Some products in your cart are no longer available. Please review your cart."
        return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)

    # ---------------------------- status changes ----------------------------

    async def cancel_own_order(self, order_uid: uuid.UUID, user_uid: uuid.UUID) -> dict[str, Any]:
        order = await self._get_order(order_uid, user_uid, lock=True)
        if order.status != OrderStatus.PENDING:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only pending orders can be cancelled",
            )
        return await self._transition(order, OrderStatus.CANCELLED)

    async def change_status(self, order_uid: uuid.UUID, new_status: OrderStatus) -> dict[str, Any]:
        order = await self._get_order(order_uid, None, lock=True)
        return await self._transition(order, new_status)

    async def _transition(self, order: Order, new_status: OrderStatus) -> dict[str, Any]:
        current = OrderStatus(order.status)
        if new_status not in TRANSITIONS[current]:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot change order status from {current} to {new_status}",
            )

        items = (await self.session.exec(select(OrderItem).where(OrderItem.order_uid == order.uid))).all()
        lines = [(item.product_uid, item.quantity) for item in items]

        try:
            if current == OrderStatus.PENDING and new_status == OrderStatus.PAID:
                await self.inventory.confirm(lines)
            elif current == OrderStatus.PENDING and new_status == OrderStatus.CANCELLED:
                await self.inventory.release(lines)
            elif current == OrderStatus.PAID and new_status == OrderStatus.CANCELLED:
                await self.inventory.restock(lines)
        except InventoryError as error:
            await self.session.rollback()
            logger.error("Inventory rejected %s -> %s for %s: %s", current, new_status, order.uid, error)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Inventory could not apply this change: {error.message}",
            )
        except Exception:
            await self.session.rollback()
            raise

        order.status = new_status.value
        await self.session.commit()
        return await self.get_order(order.uid)
