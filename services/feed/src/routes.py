import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel.ext.asyncio.session import AsyncSession

from .database import get_session
from .schemas import FeedCategoryResponse, FeedProductResponse
from .service import FeedService

router = APIRouter()


def get_service(session: AsyncSession = Depends(get_session)) -> FeedService:
    return FeedService(session)


def parse_ids(ids: str | None) -> list[uuid.UUID] | None:
    if ids is None:
        return None
    try:
        return [uuid.UUID(part) for part in ids.split(",") if part.strip()]
    except ValueError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid product id in ids")


@router.get("/categories", response_model=list[FeedCategoryResponse])
async def list_categories(service: FeedService = Depends(get_service)):
    return await service.list_categories()


@router.get("/products", response_model=list[FeedProductResponse])
async def list_products(
    q: str | None = Query(default=None, max_length=100, description="Search in name and description"),
    category_uid: uuid.UUID | None = None,
    ids: str | None = Query(default=None, description="Comma-separated product ids"),
    service: FeedService = Depends(get_service),
):
    return await service.list_products(query=q, category_uid=category_uid, ids=parse_ids(ids))


@router.get("/products/{product_uid}", response_model=FeedProductResponse)
async def get_product(product_uid: uuid.UUID, service: FeedService = Depends(get_service)):
    product = await service.get_product(product_uid)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
    return product
