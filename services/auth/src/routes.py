import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlmodel.ext.asyncio.session import AsyncSession

from .database import get_session
from .models import AuthUser
from .schemas import (
    AccountResponse,
    AdminUserUpdate,
    ChangePasswordRequest,
    LoginRequest,
    RefreshRequest,
    SignupRequest,
    TokenResponse,
)
from .security import (
    CurrentUser,
    decode_token,
    get_current_user,
    require_admin,
    unauthorized,
    user_from_payload,
)
from .service import AuthService
from .tokens import create_access_token, create_refresh_token

router = APIRouter()


def get_service(request: Request, session: AsyncSession = Depends(get_session)) -> AuthService:
    return AuthService(session, request.app.state.events)


def issue_tokens(user: AuthUser) -> TokenResponse:
    return TokenResponse(
        access_token=create_access_token(user),
        refresh_token=create_refresh_token(user),
        user=AccountResponse.model_validate(user),
    )


@router.post("/signup", response_model=AccountResponse, status_code=status.HTTP_201_CREATED)
async def signup(data: SignupRequest, service: AuthService = Depends(get_service)):
    return await service.register(data)


@router.post("/login", response_model=TokenResponse)
async def login(data: LoginRequest, service: AuthService = Depends(get_service)):
    user = await service.authenticate(data.email, data.password)
    return issue_tokens(user)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(data: RefreshRequest, service: AuthService = Depends(get_service)):
    claims = user_from_payload(decode_token(data.refresh_token, "refresh"))
    # Reload the account so deleted users are rejected and role changes take effect.
    user = await service.get_by_uid(claims.uid)
    if user is None:
        raise unauthorized("Account no longer exists")
    return issue_tokens(user)


@router.get("/me", response_model=AccountResponse)
async def me(
    current: CurrentUser = Depends(get_current_user),
    service: AuthService = Depends(get_service),
):
    return await service.get_or_404(current.uid)


@router.post("/me/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    data: ChangePasswordRequest,
    current: CurrentUser = Depends(get_current_user),
    service: AuthService = Depends(get_service),
):
    user = await service.get_or_404(current.uid)
    await service.change_password(user, data.current_password, data.new_password)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/users/{user_uid}", response_model=AccountResponse)
async def admin_update_user(
    user_uid: uuid.UUID,
    data: AdminUserUpdate,
    admin: CurrentUser = Depends(require_admin),
    service: AuthService = Depends(get_service),
):
    if user_uid == admin.uid and data.is_admin is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove your own admin rights",
        )
    user = await service.get_or_404(user_uid)
    return await service.admin_update(user, data)


@router.delete("/users/{user_uid}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_uid: uuid.UUID,
    current: CurrentUser = Depends(get_current_user),
    service: AuthService = Depends(get_service),
):
    if user_uid != current.uid and not current.is_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own account",
        )
    if user_uid == current.uid and current.is_admin:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Admins cannot delete their own account",
        )
    user = await service.get_or_404(user_uid)
    await service.delete(user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
