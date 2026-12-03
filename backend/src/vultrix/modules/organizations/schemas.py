"""Pydantic v2 schemas and protocols for organizations, RBAC, API keys, and audit queries."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field

from vultrix.modules.organizations.rbac import Role


@dataclass(frozen=True, slots=True)
class DirectoryUser:
    id: UUID
    email: str
    full_name: str


class UserDirectoryProtocol(Protocol):
    """Port implemented by identity service and injected at composition root."""

    async def lookup_users_by_ids(self, user_ids: list[UUID]) -> dict[UUID, Any]: ...


class InvitationSender(Protocol):
    """Port for sending org invitations."""

    async def send_org_invitation(
        self, *, to_email: str, org_name: str, role: str, token: str
    ) -> None: ...


@dataclass(frozen=True, slots=True)
class OrgCaller:
    """Authenticated caller resolved inside an organization context."""

    org_id: UUID
    user_id: UUID
    email: str
    role: Role
    is_api_key: bool = False
    api_key_id: UUID | None = None
    api_key_scopes: frozenset[str] | None = None
    mfa_verified: bool = False


class OrgCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    slug: str = Field(min_length=2, max_length=80, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


class OrgUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    retention_days: int | None = Field(default=None, ge=7, le=3650)
    internal_scan_allowed: bool | None = None
    branding_json: dict[str, Any] | None = None


class OrgKillSwitchRequest(BaseModel):
    paused: bool


class OrgResponse(BaseModel):
    id: UUID
    name: str
    slug: str
    status: str
    retention_days: int
    internal_scan_allowed: bool
    ai_enabled: bool
    risk_weights_json: dict[str, float]
    branding_json: dict[str, Any]
    max_concurrent_scans: int
    kill_switch_paused: bool
    created_at: datetime
    caller_role: Role | None = None


class MemberResponse(BaseModel):
    user_id: UUID
    email: str | None
    full_name: str | None
    role: Role
    status: str
    created_at: datetime


class MemberRoleUpdateRequest(BaseModel):
    role: Role


class InvitationCreateRequest(BaseModel):
    email: EmailStr
    role: Role


class InvitationResponse(BaseModel):
    id: UUID
    org_id: UUID
    email: str
    role: Role
    expires_at: datetime
    accepted_at: datetime | None
    created_at: datetime


class InvitationAcceptRequest(BaseModel):
    token: str = Field(min_length=16, max_length=256)


class ApiKeyCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    scopes: list[str] = Field(min_length=1)
    expires_in_days: int = Field(default=90, ge=1, le=365)


class ApiKeyResponse(BaseModel):
    id: UUID
    org_id: UUID
    name: str
    key_prefix: str
    scopes: list[str]
    expires_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class ApiKeyCreateResponse(ApiKeyResponse):
    plaintext_key: str


class AuditLogResponse(BaseModel):
    id: UUID
    org_id: UUID | None
    actor_user_id: UUID | None
    actor_api_key_id: UUID | None
    actor_type: str
    action: str
    resource_type: str
    resource_id: str | None
    ip_address: str | None
    outcome: str
    details_json: dict[str, Any]
    created_at: datetime


class AdminOrgStatusRequest(BaseModel):
    status: str = Field(pattern=r"^(active|suspended)$")


class AdminOrgQuotasRequest(BaseModel):
    max_concurrent_scans: int = Field(ge=1, le=500)


class AdminGlobalKillSwitchRequest(BaseModel):
    paused: bool
