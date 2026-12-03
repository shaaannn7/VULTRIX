"""FastAPI routes for workspace operator and directory users (login system removed)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, status

from vultrix.modules.identity.schemas import (
    UserCreateRequest,
    UserProfileResponse,
    UserUpdateRequest,
)
from vultrix.modules.identity.service import IdentityService

router = APIRouter(tags=["Users"])


def get_identity_service(request: Request) -> IdentityService:
    svc: IdentityService = request.app.state.identity_service
    return svc


@router.get("/users/me", response_model=UserProfileResponse)
async def get_me(svc: IdentityService = Depends(get_identity_service)) -> UserProfileResponse:
    principal = await svc.get_default_principal()
    return await svc.get_profile(principal.user_id)


@router.patch("/users/me", response_model=UserProfileResponse)
async def update_me(
    body: UserUpdateRequest,
    svc: IdentityService = Depends(get_identity_service),
) -> UserProfileResponse:
    principal = await svc.get_default_principal()
    return await svc.update_profile(principal.user_id, full_name=body.full_name)


@router.post("/users", response_model=UserProfileResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    body: UserCreateRequest,
    request: Request,
    svc: IdentityService = Depends(get_identity_service),
) -> UserProfileResponse:
    ip = request.client.host if request.client else None
    ua = request.headers.get("User-Agent")
    return await svc.create_user(
        email=body.email,
        full_name=body.full_name,
        ip_address=ip,
        user_agent=ua,
    )
