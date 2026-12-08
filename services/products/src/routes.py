import uuid
from decimal import Decimal
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
from sqlmodel.ext.asyncio.session import AsyncSession

from .database import get_session
from .schemas import CategoryCreate, CategoryResponse, CategoryUpdate, ProductResponse
from .security import CurrentUser, require_admin
from .service import CatalogService
from .storage import delete_image, upload_image

router = APIRouter()

Price = Annotated[Decimal, Form(gt=0, max_digits=10, decimal_places=2)]
Name = Annotated[str, Form(min_length=1, max_length=200)]
Description = Annotated[str, Form(max_length=5000)]


def get_service(request: Request, session: AsyncSession = Depends(get_session)) -> CatalogService:
    return CatalogService(session, request.app.state.events)


def parse_category(value: str | None) -> uuid.UUID | None:
    """Form value -> category uid. Missing/blank means "no category"."""
    if value is None or value.strip() == "":
        return None
    try:
        return uuid.UUID(value)
    except ValueError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid category id")


def has_file(image: UploadFile | None) -> bool:
    return image is not None and bool(image.filename)


# ------------------------------ categories ------------------------------

@router.get("/categories", response_model=list[CategoryResponse])
async def list_categories(service: CatalogService = Depends(get_service)):
    return await service.list_categories()


@router.post("/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
async def create_category(
    data: CategoryCreate,
    _: CurrentUser = Depends(require_admin),
    service: CatalogService = Depends(get_service),
):
    return await service.create_category(data)


@router.patch("/categories/{category_uid}", response_model=CategoryResponse)
async def update_category(
    category_uid: uuid.UUID,
    data: CategoryUpdate,
    _: CurrentUser = Depends(require_admin),
    service: CatalogService = Depends(get_service),
):
    category = await service.get_category_or_404(category_uid)
    return await service.update_category(category, data)


@router.delete("/categories/{category_uid}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category(
    category_uid: uuid.UUID,
    _: CurrentUser = Depends(require_admin),
    service: CatalogService = Depends(get_service),
):
    category = await service.get_category_or_404(category_uid)
    await service.delete_category(category)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------- admin ops -------------------------------

@router.post("/admin/resync")
async def resync_catalog(
    _: CurrentUser = Depends(require_admin),
    service: CatalogService = Depends(get_service),
):
    return {"republished": await service.resync()}


# ------------------------------- products -------------------------------

@router.get("/", response_model=list[ProductResponse])
async def list_products(service: CatalogService = Depends(get_service)):
    return await service.list_products()


@router.get("/{product_uid}", response_model=ProductResponse)
async def get_product(product_uid: uuid.UUID, service: CatalogService = Depends(get_service)):
    return await service.get_product_or_404(product_uid)


@router.post("/", response_model=ProductResponse, status_code=status.HTTP_201_CREATED)
async def create_product(
    name: Name,
    price: Price,
    available_quantity: Annotated[int, Form(ge=0, le=1_000_000)],
    description: Description = "",
    category_uid: Annotated[str | None, Form()] = None,
    image: Annotated[UploadFile | None, File()] = None,
    _: CurrentUser = Depends(require_admin),
    service: CatalogService = Depends(get_service),
):
    image_url = await upload_image(image) if has_file(image) else None
    try:
        return await service.create_product(
            name=name.strip(),
            description=description.strip(),
            price=price,
            available_quantity=available_quantity,
            category_uid=parse_category(category_uid),
            image_url=image_url,
        )
    except Exception:
        await delete_image(image_url)
        raise


@router.patch("/{product_uid}", response_model=ProductResponse)
async def update_product(
    product_uid: uuid.UUID,
    name: Annotated[str | None, Form(min_length=1, max_length=200)] = None,
    description: Annotated[str | None, Form(max_length=5000)] = None,
    price: Annotated[Decimal | None, Form(gt=0, max_digits=10, decimal_places=2)] = None,
    category_uid: Annotated[str | None, Form()] = None,
    clear_category: Annotated[bool, Form()] = False,
    remove_image: Annotated[bool, Form()] = False,
    image: Annotated[UploadFile | None, File()] = None,
    _: CurrentUser = Depends(require_admin),
    service: CatalogService = Depends(get_service),
):
    """Partial update. Omitted fields are kept.

    Form posts cannot send an explicit null, so clearing uses flags:
    clear_category=true removes the category, remove_image=true removes the image.
    """
    product = await service.get_product_or_404(product_uid)
    old_image = product.image_url

    changes: dict[str, Any] = {}
    if name is not None:
        changes["name"] = name.strip()
    if description is not None:
        changes["description"] = description.strip()
    if price is not None:
        changes["price"] = price
    if clear_category:
        changes["category_uid"] = None
    elif category_uid is not None:
        changes["category_uid"] = parse_category(category_uid)
    if has_file(image):
        changes["image_url"] = await upload_image(image)
    elif remove_image:
        changes["image_url"] = None

    try:
        updated = await service.update_product(product, changes)
    except Exception:
        if "image_url" in changes:
            await delete_image(changes["image_url"])
        raise
    if "image_url" in changes and old_image != updated.image_url:
        await delete_image(old_image)
    return updated


@router.delete("/{product_uid}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_product(
    product_uid: uuid.UUID,
    _: CurrentUser = Depends(require_admin),
    service: CatalogService = Depends(get_service),
):
    product = await service.get_product_or_404(product_uid)
    image_url = product.image_url
    await service.delete_product(product)
    await delete_image(image_url)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
