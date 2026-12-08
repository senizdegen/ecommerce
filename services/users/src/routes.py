import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlmodel.ext.asyncio.session import AsyncSession

from .database import get_session
from .schemas import ProfileUpdate, UserProfileResponse
from .security import CurrentUser, get_current_user, require_admin
from .service import UserService

router = APIRouter()


def get_service(session: AsyncSession = Depends(get_session)) -> UserService:
    return UserService(session)


@router.get("/", response_model=list[UserProfileResponse])
async def list_users(
    _: CurrentUser = Depends(require_admin),
    service: UserService = Depends(get_service),
):
    return await service.list_profiles()


@router.get("/me", response_model=UserProfileResponse)
async def get_my_profile(
    current: CurrentUser = Depends(get_current_user),
    service: UserService = Depends(get_service),
):
    return await service.get_or_404(current.uid)


@router.patch("/me", response_model=UserProfileResponse)
async def update_my_profile(
    data: ProfileUpdate,
    current: CurrentUser = Depends(get_current_user),
    service: UserService = Depends(get_service),
):
    profile = await service.get_or_404(current.uid)
    return await service.update(profile, data)


@router.get("/{user_uid}", response_model=UserProfileResponse)
async def get_user(
    user_uid: uuid.UUID,
    current: CurrentUser = Depends(get_current_user),
    service: UserService = Depends(get_service),
):
    if user_uid != current.uid and not current.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not allowed")
    return await service.get_or_404(user_uid)


@router.patch("/{user_uid}", response_model=UserProfileResponse)
async def update_user(
    user_uid: uuid.UUID,
    data: ProfileUpdate,
    _: CurrentUser = Depends(require_admin),
    service: UserService = Depends(get_service),
):
    profile = await service.get_or_404(user_uid)
    return await service.update(profile, data)
