import logging
import uuid
from decimal import Decimal
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import selectinload
from sqlmodel import desc, select
from sqlmodel.ext.asyncio.session import AsyncSession

from .messaging import EventPublisher
from .models import Category, Product
from .schemas import CategoryCreate, CategoryUpdate

logger = logging.getLogger(__name__)


def product_snapshot(product: Product) -> dict[str, Any]:
    """Full product state carried by product events (consumers upsert from it)."""
    return {
        "product_uid": str(product.uid),
        "name": product.name,
        "description": product.description,
        "price": str(product.price),
        "image_url": product.image_url,
        "category_uid": str(product.category_uid) if product.category_uid else None,
        "category_name": product.category.name if product.category else None,
    }


class CatalogService:
    def __init__(self, session: AsyncSession, events: EventPublisher) -> None:
        self.session = session
        self.events = events

    # ----------------------------- categories -----------------------------

    async def list_categories(self) -> list[Category]:
        return list((await self.session.exec(select(Category).order_by(Category.name))).all())

    async def get_category_or_404(self, uid: uuid.UUID) -> Category:
        category = await self.session.get(Category, uid)
        if category is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found")
        return category

    async def _ensure_category_name_free(self, name: str, exclude: uuid.UUID | None = None) -> None:
        statement = select(Category).where(func.lower(Category.name) == name.lower())
        existing = (await self.session.exec(statement)).first()
        if existing is not None and existing.uid != exclude:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A category with this name already exists",
            )

    async def create_category(self, data: CategoryCreate) -> Category:
        await self._ensure_category_name_free(data.name)
        category = Category(name=data.name, description=data.description)
        self.session.add(category)
        await self.session.commit()
        await self.session.refresh(category)
        return category

    async def update_category(self, category: Category, data: CategoryUpdate) -> Category:
        renamed = data.name is not None and data.name != category.name
        if renamed:
            await self._ensure_category_name_free(data.name, exclude=category.uid)
            category.name = data.name
        if "description" in data.model_fields_set:
            category.description = data.description
        await self.session.commit()
        await self.session.refresh(category)
        if renamed:
            # The feed stores category names denormalized: push the new name.
            for product in await self._products_in_category(category.uid):
                await self._publish("product.updated", product)
        return category

    async def delete_category(self, category: Category) -> None:
        if await self._products_in_category(category.uid):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Category still has products; move or delete them first",
            )
        await self.session.delete(category)
        await self.session.commit()

    async def _products_in_category(self, category_uid: uuid.UUID) -> list[Product]:
        statement = (
            select(Product)
            .where(Product.category_uid == category_uid)
            .options(selectinload(Product.category))
        )
        return list((await self.session.exec(statement)).all())

    # ------------------------------ products ------------------------------

    async def list_products(self) -> list[Product]:
        statement = (
            select(Product)
            .options(selectinload(Product.category))
            .order_by(desc(Product.created_at))
        )
        return list((await self.session.exec(statement)).all())

    async def get_product(self, uid: uuid.UUID) -> Product | None:
        statement = (
            select(Product)
            .where(Product.uid == uid)
            .options(selectinload(Product.category))
            .execution_options(populate_existing=True)
        )
        return (await self.session.exec(statement)).first()

    async def get_product_or_404(self, uid: uuid.UUID) -> Product:
        product = await self.get_product(uid)
        if product is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
        return product

    async def _validate_category(self, category_uid: uuid.UUID | None) -> None:
        if category_uid is not None and await self.session.get(Category, category_uid) is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unknown category")

    async def create_product(
        self,
        *,
        name: str,
        description: str,
        price: Decimal,
        available_quantity: int,
        category_uid: uuid.UUID | None,
        image_url: str | None,
    ) -> Product:
        await self._validate_category(category_uid)
        product = Product(
            name=name,
            description=description,
            price=price,
            category_uid=category_uid,
            image_url=image_url,
        )
        self.session.add(product)
        await self.session.commit()
        product = await self.get_product_or_404(product.uid)

        try:
            await self.events.publish(
                "product.created",
                {**product_snapshot(product), "available_quantity": available_quantity},
            )
        except Exception:
            # Inventory and feed never heard of it: undo so the catalog stays consistent.
            logger.exception("Could not publish product.created; rolling back product")
            await self.session.delete(product)
            await self.session.commit()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Catalog sync is unavailable, please try again",
            )
        return product

    async def update_product(self, product: Product, changes: dict[str, Any]) -> Product:
        if "category_uid" in changes:
            await self._validate_category(changes["category_uid"])
        for field, value in changes.items():
            setattr(product, field, value)
        await self.session.commit()
        product = await self.get_product_or_404(product.uid)
        await self._publish("product.updated", product)
        return product

    async def delete_product(self, product: Product) -> None:
        uid = str(product.uid)
        await self.session.delete(product)
        await self.session.commit()
        try:
            await self.events.publish("product.deleted", {"product_uid": uid})
        except Exception:
            logger.exception("Could not publish product.deleted for %s", uid)

    async def resync(self) -> int:
        """Re-publish every product so read models (feed) can be rebuilt."""
        products = await self.list_products()
        for product in products:
            await self.events.publish("product.updated", product_snapshot(product))
        return len(products)

    async def _publish(self, routing_key: str, product: Product) -> None:
        try:
            await self.events.publish(routing_key, product_snapshot(product))
        except Exception:
            # The database change is committed; POST /admin/resync repairs the feed.
            logger.exception("Could not publish %s for %s", routing_key, product.uid)
