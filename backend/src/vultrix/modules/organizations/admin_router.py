"""SaaS-only Super Administrator routes (strictly outside tenant data RLS)."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request

from vultrix.core.errors import PermissionDeniedError
from vultrix.modules.organizations.schemas import (
    AdminGlobalKillSwitchRequest,
    AdminOrgQuotasRequest,
    AdminOrgStatusRequest,
    AuditLogResponse,
    OrgResponse,
)
from vultrix.modules.organizations.service import PlatformAdminService

admin_router = APIRouter(prefix="/admin", tags=["PlatformAdmin"])

SuperAdminResolver = Callable[[Request], Awaitable[UUID]]


def _get_admin_service(request: Request) -> PlatformAdminService:
    svc: PlatformAdminService = request.app.state.platform_admin_service
    return svc


async def _require_super_admin(request: Request) -> UUID:
    resolver: Callable[[Request], Awaitable[tuple[UUID, str, bool]]] = (
        request.app.state.resolve_user_principal
    )
    user_id, _, is_super_admin = await resolver(request)
    if not is_super_admin:
        raise PermissionDeniedError("Super Administrator role required.")
    return user_id


@admin_router.get("/orgs", response_model=list[OrgResponse])
async def admin_list_orgs(
    _admin_id: UUID = Depends(_require_super_admin),
    svc: PlatformAdminService = Depends(_get_admin_service),
) -> list[OrgResponse]:
    return await svc.list_orgs()


@admin_router.post("/orgs/{org_id}/status", response_model=OrgResponse)
async def admin_set_org_status(
    org_id: UUID,
    body: AdminOrgStatusRequest,
    admin_id: UUID = Depends(_require_super_admin),
    svc: PlatformAdminService = Depends(_get_admin_service),
) -> OrgResponse:
    return await svc.set_org_status(actor_user_id=admin_id, org_id=org_id, status_val=body.status)


@admin_router.patch("/orgs/{org_id}/quotas", response_model=OrgResponse)
async def admin_set_org_quotas(
    org_id: UUID,
    body: AdminOrgQuotasRequest,
    admin_id: UUID = Depends(_require_super_admin),
    svc: PlatformAdminService = Depends(_get_admin_service),
) -> OrgResponse:
    return await svc.set_org_quotas(
        actor_user_id=admin_id,
        org_id=org_id,
        max_concurrent_scans=body.max_concurrent_scans,
    )


@admin_router.post("/kill-switch")
async def admin_toggle_kill_switch(
    body: AdminGlobalKillSwitchRequest,
    admin_id: UUID = Depends(_require_super_admin),
    svc: PlatformAdminService = Depends(_get_admin_service),
) -> dict[str, bool]:
    return await svc.set_global_kill_switch(actor_user_id=admin_id, paused=body.paused)


@admin_router.get("/audit-logs", response_model=list[AuditLogResponse])
async def admin_list_platform_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    _admin_id: UUID = Depends(_require_super_admin),
    svc: PlatformAdminService = Depends(_get_admin_service),
) -> list[AuditLogResponse]:
    return await svc.list_platform_audit_logs(limit=limit)
