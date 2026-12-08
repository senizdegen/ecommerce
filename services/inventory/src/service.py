"""Stock operations.

Lifecycle of a unit:  available --reserve--> reserved --confirm--> sold
                                   <--release--
Sold units return to available through restock (e.g. a paid order is cancelled).

Batch operations are all-or-nothing and lock rows in a fixed order to avoid deadlocks.
"""

import logging
import uuid
from collections import Counter
from collections.abc import Callable
from typing import Any

from fastapi import HTTPException, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from .messaging import EventPublisher
from .models import Inventory
from .schemas import StockItem

logger = logging.getLogger(__name__)


def stock_snapshot(inventory: Inventory) -> dict[str, Any]:
    return {
        "product_uid": str(inventory.product_uid),
        "available_quantity": inventory.available_quantity,
        "reserved_quantity": inventory.reserved_quantity,
    }


def _merge(items: list[StockItem]) -> dict[uuid.UUID, int]:
    totals: Counter[uuid.UUID] = Counter()
    for item in items:
        totals[item.product_uid] += item.quantity
    return dict(totals)


class InventoryService:
    def __init__(self, session: AsyncSession, events: EventPublisher) -> None:
        self.session = session
        self.events = events

    async def get(self, product_uid: uuid.UUID) -> Inventory | None:
        return await self.session.get(Inventory, product_uid)

    async def get_or_404(self, product_uid: uuid.UUID) -> Inventory:
        inventory = await self.get(product_uid)
        if inventory is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Inventory not found")
        return inventory

    async def set_available(self, product_uid: uuid.UUID, quantity: int) -> Inventory:
        inventory = await self._lock([product_uid])
        row = inventory[product_uid]
        row.available_quantity = quantity
        await self._commit_and_publish(inventory.values())
        return row

    async def reserve(self, items: list[StockItem]) -> None:
        def apply(row: Inventory, qty: int) -> None:
            row.available_quantity -= qty
            row.reserved_quantity += qty

        await self._batch(items, apply, check=lambda row, qty: row.available_quantity >= qty,
                          error="Not enough stock")

    async def release(self, items: list[StockItem]) -> None:
        def apply(row: Inventory, qty: int) -> None:
            row.reserved_quantity -= qty
            row.available_quantity += qty

        await self._batch(items, apply, check=lambda row, qty: row.reserved_quantity >= qty,
                          error="Not enough reserved stock to release")

    async def confirm(self, items: list[StockItem]) -> None:
        def apply(row: Inventory, qty: int) -> None:
            row.reserved_quantity -= qty

        await self._batch(items, apply, check=lambda row, qty: row.reserved_quantity >= qty,
                          error="Not enough reserved stock to confirm")

    async def restock(self, items: list[StockItem]) -> None:
        def apply(row: Inventory, qty: int) -> None:
            row.available_quantity += qty

        # Products deleted meanwhile have nothing to return stock to.
        await self._batch(items, apply, check=lambda row, qty: True, error="", skip_missing=True)

    async def _lock(self, product_uids: list[uuid.UUID]) -> dict[uuid.UUID, Inventory]:
        statement = (
            select(Inventory)
            .where(Inventory.product_uid.in_(product_uids))
            .order_by(Inventory.product_uid)
            .with_for_update()
        )
        rows = {row.product_uid: row for row in (await self.session.exec(statement)).all()}
        missing = [str(uid) for uid in product_uids if uid not in rows]
        if missing:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"message": "Inventory not found", "product_uids": missing},
            )
        return rows

    async def _batch(
        self,
        items: list[StockItem],
        apply: Callable[[Inventory, int], None],
        *,
        check: Callable[[Inventory, int], bool],
        error: str,
        skip_missing: bool = False,
    ) -> None:
        wanted = _merge(items)
        if skip_missing:
            existing = await self._existing(list(wanted))
            wanted = {uid: qty for uid, qty in wanted.items() if uid in existing}
            if not wanted:
                return
        rows = await self._lock(sorted(wanted))
        failed = [str(uid) for uid, qty in wanted.items() if not check(rows[uid], qty)]
        if failed:
            await self.session.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"message": error, "product_uids": failed},
            )
        for uid, qty in wanted.items():
            apply(rows[uid], qty)
        await self._commit_and_publish(rows.values())

    async def _existing(self, product_uids: list[uuid.UUID]) -> set[uuid.UUID]:
        statement = select(Inventory.product_uid).where(Inventory.product_uid.in_(product_uids))
        return set((await self.session.exec(statement)).all())

    async def _commit_and_publish(self, rows) -> None:
        rows = list(rows)
        await self.session.commit()
        for row in rows:
            await self._publish(row)

    async def _publish(self, row: Inventory) -> None:
        try:
            await self.events.publish("inventory.updated", stock_snapshot(row))
        except Exception:
            # Stock is committed; the feed catches up on the next change or a resync.
            logger.exception("Could not publish inventory.updated for %s", row.product_uid)

    async def resync(self) -> int:
        rows = list((await self.session.exec(select(Inventory))).all())
        for row in rows:
            await self._publish(row)
        return len(rows)

    # ------------------ product events (products service) ------------------

    async def on_product_created(self, data: dict[str, Any]) -> None:
        product_uid = uuid.UUID(data["product_uid"])
        if await self.get(product_uid) is not None:
            return  # duplicate delivery
        self.session.add(
            Inventory(
                product_uid=product_uid,
                available_quantity=max(0, int(data.get("available_quantity", 0))),
                reserved_quantity=0,
            )
        )
        await self.session.commit()

    async def on_product_deleted(self, data: dict[str, Any]) -> None:
        inventory = await self.get(uuid.UUID(data["product_uid"]))
        if inventory is not None:
            await self.session.delete(inventory)
            await self.session.commit()
