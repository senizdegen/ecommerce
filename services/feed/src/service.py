import uuid
from typing import Any

from sqlalchemy import func, or_
from sqlmodel import desc, select
from sqlmodel.ext.asyncio.session import AsyncSession

from .models import FeedProduct
from .schemas import ProductSnapshot, StockSnapshot


def _like_pattern(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


class FeedService:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def list_products(
        self,
        *,
        query: str | None = None,
        category_uid: uuid.UUID | None = None,
        ids: list[uuid.UUID] | None = None,
    ) -> list[FeedProduct]:
        statement = select(FeedProduct).order_by(desc(FeedProduct.created_at))
        if query:
            pattern = _like_pattern(query.strip())
            statement = statement.where(
                or_(FeedProduct.name.ilike(pattern), FeedProduct.description.ilike(pattern))
            )
        if category_uid is not None:
            statement = statement.where(FeedProduct.category_uid == category_uid)
        if ids is not None:
            statement = statement.where(FeedProduct.uid.in_(ids))
        return list((await self.session.exec(statement)).all())

    async def get_product(self, uid: uuid.UUID) -> FeedProduct | None:
        return await self.session.get(FeedProduct, uid)

    async def list_categories(self) -> list[dict[str, Any]]:
        statement = (
            select(FeedProduct.category_uid, FeedProduct.category_name, func.count())
            .where(FeedProduct.category_uid.is_not(None))
            .group_by(FeedProduct.category_uid, FeedProduct.category_name)
            .order_by(FeedProduct.category_name)
        )
        rows = (await self.session.exec(statement)).all()
        return [{"uid": uid, "name": name, "product_count": count} for uid, name, count in rows]

    # ----------------------------- event handlers -----------------------------

    async def on_product_upserted(self, payload: dict[str, Any]) -> None:
        snapshot = ProductSnapshot.model_validate(payload)
        product = await self.get_product(snapshot.product_uid)
        if product is None:
            product = FeedProduct(uid=snapshot.product_uid, available_quantity=0)
            self.session.add(product)
        product.name = snapshot.name
        product.description = snapshot.description
        product.price = snapshot.price
        product.image_url = snapshot.image_url
        product.category_uid = snapshot.category_uid
        product.category_name = snapshot.category_name
        if snapshot.available_quantity is not None:
            product.available_quantity = snapshot.available_quantity
        await self.session.commit()

    async def on_product_deleted(self, payload: dict[str, Any]) -> None:
        product = await self.get_product(uuid.UUID(payload["product_uid"]))
        if product is not None:
            await self.session.delete(product)
            await self.session.commit()

    async def on_stock_updated(self, payload: dict[str, Any]) -> None:
        snapshot = StockSnapshot.model_validate(payload)
        product = await self.get_product(snapshot.product_uid)
        if product is not None:
            product.available_quantity = snapshot.available_quantity
            await self.session.commit()
