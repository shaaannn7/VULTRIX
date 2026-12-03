"""FastAPI routes for organizations, members, invitations, API keys, and org audit logs."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response, status

from vultrix.core.pagination import PaginatedResponse
from vultrix.modules.organizations.schemas import (
    ApiKeyCreateRequest,
    ApiKeyCreateResponse,
    ApiKeyResponse,
    AuditLogResponse,
    InvitationAcceptRequest,
    InvitationCreateRequest,
    InvitationResponse,
    MemberResponse,
    MemberRoleUpdateRequest,
    OrgCaller,
    OrgCreateRequest,
    OrgKillSwitchRequest,
    OrgResponse,
    OrgUpdateRequest,
)
from vultrix.modules.organizations.service import OrganizationService

router = APIRouter(tags=["Organizations"])

UserPrincipalResolver = Callable[[Request], Awaitable[tuple[UUID, str, bool]]]
OrgCallerResolver = Callable[[UUID, Request], Awaitable[OrgCaller]]


def _get_org_service(request: Request) -> OrganizationService:
    svc: OrganizationService = request.app.state.organization_service
    return svc


async def _get_user_principal(request: Request) -> tuple[UUID, str, bool]:
    resolver: UserPrincipalResolver = request.app.state.resolve_user_principal
    return await resolver(request)


async def _get_org_caller(org_id: UUID, request: Request) -> OrgCaller:
    resolver: OrgCallerResolver = request.app.state.resolve_org_caller
    return await resolver(org_id, request)


def _client_meta(request: Request) -> tuple[str | None, str | None]:
    ip = request.client.host if request.client else None
    ua = request.headers.get("User-Agent")
    return ip, ua


@router.get("/orgs", response_model=list[OrgResponse])
async def list_orgs(
    user_info: tuple[UUID, str, bool] = Depends(_get_user_principal),
    svc: OrganizationService = Depends(_get_org_service),
) -> list[OrgResponse]:
    user_id, _, _ = user_info
    return await svc.list_user_orgs(user_id)


@router.post("/orgs", response_model=OrgResponse, status_code=status.HTTP_201_CREATED)
async def create_org(
    body: OrgCreateRequest,
    request: Request,
    user_info: tuple[UUID, str, bool] = Depends(_get_user_principal),
    svc: OrganizationService = Depends(_get_org_service),
) -> OrgResponse:
    user_id, _, _ = user_info
    ip, ua = _client_meta(request)
    return await svc.create_organization(
        owner_user_id=user_id,
        name=body.name,
        slug=body.slug,
        ip_address=ip,
        user_agent=ua,
    )


@router.get("/orgs/{org_id}", response_model=OrgResponse)
async def get_org(
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> OrgResponse:
    return await svc.get_org(caller)


@router.patch("/orgs/{org_id}", response_model=OrgResponse)
async def update_org(
    body: OrgUpdateRequest,
    request: Request,
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> OrgResponse:
    ip, ua = _client_meta(request)
    return await svc.update_org(
        caller,
        name=body.name,
        retention_days=body.retention_days,
        internal_scan_allowed=body.internal_scan_allowed,
        branding_json=body.branding_json,
        ip_address=ip,
        user_agent=ua,
    )


@router.post("/orgs/{org_id}/kill-switch", response_model=OrgResponse)
async def toggle_org_kill_switch(
    body: OrgKillSwitchRequest,
    request: Request,
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> OrgResponse:
    ip, ua = _client_meta(request)
    return await svc.set_kill_switch(caller, paused=body.paused, ip_address=ip, user_agent=ua)


@router.delete("/orgs/{org_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_org(
    request: Request,
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> Response:
    ip, ua = _client_meta(request)
    await svc.delete_organization(caller, ip_address=ip, user_agent=ua)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/orgs/{org_id}/members", response_model=list[MemberResponse])
async def list_members(
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> list[MemberResponse]:
    return await svc.list_members(caller)


@router.patch("/orgs/{org_id}/members/{target_user_id}", response_model=MemberResponse)
async def update_member_role(
    target_user_id: UUID,
    body: MemberRoleUpdateRequest,
    request: Request,
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> MemberResponse:
    ip, ua = _client_meta(request)
    return await svc.update_member_role(
        caller,
        target_user_id=target_user_id,
        new_role=body.role,
        ip_address=ip,
        user_agent=ua,
    )


@router.delete("/orgs/{org_id}/members/{target_user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(
    target_user_id: UUID,
    request: Request,
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> Response:
    ip, ua = _client_meta(request)
    await svc.remove_member(caller, target_user_id=target_user_id, ip_address=ip, user_agent=ua)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/orgs/{org_id}/invitations",
    response_model=InvitationResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_invitation(
    body: InvitationCreateRequest,
    request: Request,
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> InvitationResponse:
    ip, ua = _client_meta(request)
    return await svc.invite_member(
        caller, email=body.email, role=body.role, ip_address=ip, user_agent=ua
    )


@router.post("/invitations/accept", response_model=OrgResponse)
async def accept_invitation(
    body: InvitationAcceptRequest,
    request: Request,
    user_info: tuple[UUID, str, bool] = Depends(_get_user_principal),
    svc: OrganizationService = Depends(_get_org_service),
) -> OrgResponse:
    user_id, email, _ = user_info
    ip, ua = _client_meta(request)
    return await svc.accept_invitation(
        user_id=user_id, user_email=email, token=body.token, ip_address=ip, user_agent=ua
    )


@router.get("/orgs/{org_id}/api-keys", response_model=list[ApiKeyResponse])
async def list_api_keys(
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> list[ApiKeyResponse]:
    return await svc.list_api_keys(caller)


@router.post(
    "/orgs/{org_id}/api-keys",
    response_model=ApiKeyCreateResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_api_key(
    body: ApiKeyCreateRequest,
    request: Request,
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> ApiKeyCreateResponse:
    ip, ua = _client_meta(request)
    return await svc.create_api_key(
        caller,
        name=body.name,
        scopes=body.scopes,
        expires_in_days=body.expires_in_days,
        ip_address=ip,
        user_agent=ua,
    )


@router.delete("/orgs/{org_id}/api-keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_api_key(
    key_id: UUID,
    request: Request,
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> Response:
    ip, ua = _client_meta(request)
    await svc.revoke_api_key(caller, key_id=key_id, ip_address=ip, user_agent=ua)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/orgs/{org_id}/audit-logs", response_model=PaginatedResponse[AuditLogResponse])
async def list_org_audit_logs(
    cursor: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    caller: OrgCaller = Depends(_get_org_caller),
    svc: OrganizationService = Depends(_get_org_service),
) -> PaginatedResponse[AuditLogResponse]:
    return await svc.list_audit_logs(caller, cursor=cursor, limit=limit)
