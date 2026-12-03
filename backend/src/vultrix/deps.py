"""Composition-root dependency wiring (login system removed; optional X-API-Key auth)."""

from __future__ import annotations

from typing import TYPE_CHECKING

import structlog

from vultrix.modules.identity import IdentityService
from vultrix.modules.organizations import OrganizationService, OrgCaller

if TYPE_CHECKING:
    from uuid import UUID

    from fastapi import Request

logger = structlog.get_logger(__name__)


class LoggingInvitationSink:
    """Default structured-log invitation sink (replaced by SMTP adapter in Phase 5)."""

    async def send_org_invitation(
        self, *, to_email: str, org_name: str, role: str, token: str
    ) -> None:
        logger.info(
            "organizations.invitation.dispatched",
            recipient=to_email,
            org_name=org_name,
            role=role,
            token_len=len(token),
        )


async def resolve_user_principal(request: Request) -> tuple[UUID, str, bool]:
    """Return active workspace operator identity without requiring login."""
    identity_service: IdentityService = request.app.state.identity_service
    principal = await identity_service.get_default_principal()
    return principal.user_id, principal.email, principal.is_super_admin


async def resolve_org_caller(org_id: UUID, request: Request) -> OrgCaller:
    """Resolve caller via `X-API-Key` if provided, else active workspace operator."""
    org_service: OrganizationService = request.app.state.organization_service
    api_key = request.headers.get("X-API-Key")
    if api_key:
        return await org_service.authenticate_api_key(org_id=org_id, raw_api_key=api_key)

    identity_service: IdentityService = request.app.state.identity_service
    principal = await identity_service.get_default_principal()
    return await org_service.resolve_member_caller(
        org_id=org_id,
        user_id=principal.user_id,
        email=principal.email,
        mfa_verified=False,
    )
