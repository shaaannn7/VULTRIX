"""Organizations, RBAC, invitations, API keys, audit query, and SaaS platform services."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from vultrix.core.audit import ActorType, AuditEvent, AuditWriter
from vultrix.core.config import DeploymentMode
from vultrix.core.crypto import generate_api_key, generate_opaque_token, sha256_hex
from vultrix.core.db import bind_rls_context, tenant_session, user_session
from vultrix.core.errors import (
    AuthenticationError,
    ConflictError,
    DomainValidationError,
    NotFoundError,
    PermissionDeniedError,
)
from vultrix.core.pagination import PaginatedResponse, decode_cursor, encode_cursor
from vultrix.core.redis import global_key
from vultrix.modules.organizations.models import (
    ApiKey,
    Organization,
    OrganizationInvitation,
    OrganizationMembership,
)
from vultrix.modules.organizations.rbac import (
    ORG_ROLES,
    Permission,
    Role,
    can_manage_target_role,
    effective_permissions,
    has_permission,
)
from vultrix.modules.organizations.repository import OrganizationRepository
from vultrix.modules.organizations.schemas import (
    ApiKeyCreateResponse,
    ApiKeyResponse,
    AuditLogResponse,
    InvitationResponse,
    InvitationSender,
    MemberResponse,
    OrgCaller,
    OrgResponse,
    UserDirectoryProtocol,
)

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

    from vultrix.core.config import Settings
    from vultrix.core.redis import RedisClient


def _to_org_response(org: Organization, *, role: Role | None = None) -> OrgResponse:
    return OrgResponse(
        id=org.id,
        name=org.name,
        slug=org.slug,
        status=org.status,
        retention_days=org.retention_days,
        internal_scan_allowed=org.internal_scan_allowed,
        ai_enabled=org.ai_enabled,
        risk_weights_json=org.risk_weights_json,
        branding_json=org.branding_json,
        max_concurrent_scans=org.max_concurrent_scans,
        kill_switch_paused=org.kill_switch_paused,
        created_at=org.created_at,
        caller_role=role,
    )


def _to_api_key_response(k: ApiKey) -> ApiKeyResponse:
    return ApiKeyResponse(
        id=k.id,
        org_id=k.org_id,
        name=k.name,
        key_prefix=k.key_prefix,
        scopes=list(k.scopes_json),
        expires_at=k.expires_at,
        last_used_at=k.last_used_at,
        revoked_at=k.revoked_at,
        created_at=k.created_at,
    )


class OrganizationService:
    """Tenant-isolated organization, RBAC, invitation, API key, and audit service."""

    def __init__(
        self,
        *,
        settings: Settings,
        session_factory: async_sessionmaker[AsyncSession],
        user_directory: UserDirectoryProtocol,
        invitation_sender: InvitationSender,
    ) -> None:
        self._settings = settings
        self._session_factory = session_factory
        self._users = user_directory
        self._invitation_sender = invitation_sender

    async def list_user_orgs(self, user_id: uuid.UUID) -> list[OrgResponse]:
        async with user_session(self._session_factory, user_id=user_id) as session:
            rows = await OrganizationRepository.list_orgs_for_user(session, user_id)
            return [_to_org_response(org, role=Role(role)) for org, role in rows]

    async def ensure_default_org(self, owner_user_id: uuid.UUID) -> OrgResponse:
        """Idempotently create a default workspace org if the operator has none yet."""
        existing = await self.list_user_orgs(owner_user_id)
        if existing:
            return existing[0]
        try:
            return await self.create_organization(
                owner_user_id=owner_user_id,
                name="Default Workspace",
                slug="default-workspace",
            )
        except ConflictError:
            # Concurrent startup safety
            orgs = await self.list_user_orgs(owner_user_id)
            if orgs:
                return orgs[0]
            raise

    async def create_organization(
        self,
        *,
        owner_user_id: uuid.UUID,
        name: str,
        slug: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> OrgResponse:
        new_org_id = uuid.uuid4()
        now = datetime.now(UTC)

        try:
            async with self._session_factory() as session, session.begin():
                # Bind RLS context to the newly generated org_id so INSERT passes WITH CHECK
                await bind_rls_context(session, org_id=new_org_id, user_id=owner_user_id)
                org = Organization(
                    id=new_org_id,
                    name=name.strip(),
                    slug=slug.strip().lower(),
                    status="active",
                    created_at=now,
                )
                session.add(org)
                await session.flush()

                membership = OrganizationMembership(
                    id=uuid.uuid4(),
                    org_id=org.id,
                    user_id=owner_user_id,
                    role=Role.ORG_OWNER.value,
                    status="active",
                    created_at=now,
                )
                session.add(membership)
                await AuditWriter.record(
                    session,
                    AuditEvent(
                        action="organizations.org.created",
                        resource_type="organization",
                        resource_id=str(org.id),
                        org_id=org.id,
                        actor_user_id=owner_user_id,
                        ip_address=ip_address,
                        user_agent=user_agent,
                        details={"slug": org.slug},
                    ),
                )
                return _to_org_response(org, role=Role.ORG_OWNER)
        except IntegrityError as exc:
            raise ConflictError("Organization slug already exists.") from exc

    async def resolve_member_caller(
        self,
        *,
        org_id: uuid.UUID,
        user_id: uuid.UUID,
        email: str,
        mfa_verified: bool,
    ) -> OrgCaller:
        async with tenant_session(self._session_factory, org_id=org_id, user_id=user_id) as session:
            org = await OrganizationRepository.get_org_by_id(session, org_id)
            if org is None:
                raise PermissionDeniedError("Organization not found or access denied.")
            if org.status != "active":
                raise PermissionDeniedError("Organization is suspended.")
            membership = await OrganizationRepository.get_membership(
                session, org_id=org_id, user_id=user_id
            )
            if membership is None or membership.status != "active":
                raise PermissionDeniedError("Membership required for this organization.")
            return OrgCaller(
                org_id=org_id,
                user_id=user_id,
                email=email,
                role=Role(membership.role),
                mfa_verified=mfa_verified,
            )

    async def authenticate_api_key(self, *, org_id: uuid.UUID, raw_api_key: str) -> OrgCaller:
        if not raw_api_key.startswith("vlt_live_"):
            raise AuthenticationError("Malformed API key.")
        now = datetime.now(UTC)
        key_hash = sha256_hex(raw_api_key.strip())

        async with tenant_session(self._session_factory, org_id=org_id) as session:
            key = await OrganizationRepository.get_api_key_by_hash(
                session, org_id=org_id, key_hash=key_hash
            )
            if key is None or key.revoked_at is not None or key.expires_at <= now:
                raise AuthenticationError("Invalid, expired, or revoked API key.")

            org = await OrganizationRepository.get_org_by_id(session, org_id)
            if org is None or org.status != "active":
                raise PermissionDeniedError("Organization is unavailable or suspended.")

            membership = await OrganizationRepository.get_membership(
                session, org_id=org_id, user_id=key.created_by_user_id
            )
            if membership is None or membership.status != "active":
                raise AuthenticationError("API key owner membership is no longer active.")

            key.last_used_at = now
            return OrgCaller(
                org_id=org_id,
                user_id=key.created_by_user_id,
                email=f"apikey:{key.key_prefix}",
                role=Role(membership.role),
                is_api_key=True,
                api_key_id=key.id,
                api_key_scopes=frozenset(str(s) for s in key.scopes_json),
            )

    @staticmethod
    def assert_permission(caller: OrgCaller, permission: Permission) -> None:
        if not has_permission(caller.role, permission, api_key_scopes=caller.api_key_scopes):
            raise PermissionDeniedError(f"Missing required permission: {permission.value}")

    async def get_org(self, caller: OrgCaller) -> OrgResponse:
        self.assert_permission(caller, Permission.ORG_READ)
        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            org = await OrganizationRepository.get_org_by_id(session, caller.org_id)
            if org is None:
                raise NotFoundError("Organization not found.")
            return _to_org_response(org, role=caller.role)

    async def update_org(
        self,
        caller: OrgCaller,
        *,
        name: str | None = None,
        retention_days: int | None = None,
        internal_scan_allowed: bool | None = None,
        branding_json: dict[str, Any] | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> OrgResponse:
        if branding_json is not None and all(
            v is None for v in (name, retention_days, internal_scan_allowed)
        ):
            self.assert_permission(caller, Permission.ORG_BRANDING_MANAGE)
        else:
            self.assert_permission(caller, Permission.ORG_UPDATE_SETTINGS)

        if internal_scan_allowed is True and not self._settings.allow_internal_scanning:
            raise PermissionDeniedError("Internal network scanning is disabled by instance policy.")

        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            org = await OrganizationRepository.get_org_by_id(session, caller.org_id)
            if org is None:
                raise NotFoundError("Organization not found.")
            if name is not None:
                org.name = name.strip()
            if retention_days is not None:
                org.retention_days = retention_days
            if internal_scan_allowed is not None:
                org.internal_scan_allowed = internal_scan_allowed
            if branding_json is not None:
                org.branding_json = branding_json

            await AuditWriter.record(
                session,
                AuditEvent(
                    action="organizations.org.updated",
                    resource_type="organization",
                    resource_id=str(org.id),
                    org_id=org.id,
                    actor_user_id=caller.user_id,
                    actor_api_key_id=caller.api_key_id,
                    actor_type=ActorType.API_KEY if caller.is_api_key else ActorType.USER,
                    ip_address=ip_address,
                    user_agent=user_agent,
                ),
            )
            return _to_org_response(org, role=caller.role)

    async def set_kill_switch(
        self,
        caller: OrgCaller,
        *,
        paused: bool,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> OrgResponse:
        self.assert_permission(caller, Permission.ORG_KILL_SWITCH)
        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            org = await OrganizationRepository.get_org_by_id(session, caller.org_id)
            if org is None:
                raise NotFoundError("Organization not found.")
            org.kill_switch_paused = paused
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="organizations.kill_switch.toggled",
                    resource_type="organization",
                    resource_id=str(org.id),
                    org_id=org.id,
                    actor_user_id=caller.user_id,
                    ip_address=ip_address,
                    user_agent=user_agent,
                    details={"paused": paused},
                ),
            )
            return _to_org_response(org, role=caller.role)

    async def delete_organization(
        self,
        caller: OrgCaller,
        *,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> None:
        self.assert_permission(caller, Permission.ORG_DELETE)
        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            org = await OrganizationRepository.get_org_by_id(session, caller.org_id)
            if org is None:
                raise NotFoundError("Organization not found.")
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="organizations.org.deleted",
                    resource_type="organization",
                    resource_id=str(org.id),
                    org_id=org.id,
                    actor_user_id=caller.user_id,
                    ip_address=ip_address,
                    user_agent=user_agent,
                    details={"slug": org.slug},
                ),
            )
            await session.delete(org)

    async def list_members(self, caller: OrgCaller) -> list[MemberResponse]:
        self.assert_permission(caller, Permission.MEMBERS_READ)
        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            memberships = await OrganizationRepository.list_memberships(
                session, org_id=caller.org_id
            )
        user_map = await self._users.lookup_users_by_ids([m.user_id for m in memberships])
        return [
            MemberResponse(
                user_id=m.user_id,
                email=getattr(user_map.get(m.user_id), "email", None),
                full_name=getattr(user_map.get(m.user_id), "full_name", None),
                role=Role(m.role),
                status=m.status,
                created_at=m.created_at,
            )
            for m in memberships
        ]

    async def update_member_role(
        self,
        caller: OrgCaller,
        *,
        target_user_id: uuid.UUID,
        new_role: Role,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> MemberResponse:
        self.assert_permission(caller, Permission.MEMBERS_ASSIGN_ROLE)
        if new_role not in ORG_ROLES or not can_manage_target_role(caller.role, new_role):
            raise PermissionDeniedError("Cannot assign requested role.")

        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            target = await OrganizationRepository.get_membership(
                session, org_id=caller.org_id, user_id=target_user_id
            )
            if target is None:
                raise NotFoundError("Member not found.")
            current_role = Role(target.role)
            if not can_manage_target_role(caller.role, current_role):
                raise PermissionDeniedError(
                    "Cannot modify a member with equal or higher privilege."
                )
            if current_role == Role.ORG_OWNER and new_role != Role.ORG_OWNER:
                owners = await OrganizationRepository.count_active_owners(
                    session, org_id=caller.org_id
                )
                if owners <= 1:
                    raise ConflictError("Organization must retain at least one Organization Owner.")

            target.role = new_role.value
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="organizations.member.role_updated",
                    resource_type="organization_membership",
                    resource_id=str(target.id),
                    org_id=caller.org_id,
                    actor_user_id=caller.user_id,
                    ip_address=ip_address,
                    user_agent=user_agent,
                    details={
                        "target_user_id": str(target_user_id),
                        "from_role": current_role.value,
                        "to_role": new_role.value,
                    },
                ),
            )
            created_at = target.created_at
            status_val = target.status

        user_map = await self._users.lookup_users_by_ids([target_user_id])
        u = user_map.get(target_user_id)
        return MemberResponse(
            user_id=target_user_id,
            email=getattr(u, "email", None),
            full_name=getattr(u, "full_name", None),
            role=new_role,
            status=status_val,
            created_at=created_at,
        )

    async def remove_member(
        self,
        caller: OrgCaller,
        *,
        target_user_id: uuid.UUID,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> None:
        self.assert_permission(caller, Permission.MEMBERS_INVITE_REMOVE)
        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            target = await OrganizationRepository.get_membership(
                session, org_id=caller.org_id, user_id=target_user_id
            )
            if target is None:
                raise NotFoundError("Member not found.")
            current_role = Role(target.role)
            if not can_manage_target_role(caller.role, current_role):
                raise PermissionDeniedError("Cannot remove an Organization Owner.")
            if current_role == Role.ORG_OWNER:
                owners = await OrganizationRepository.count_active_owners(
                    session, org_id=caller.org_id
                )
                if owners <= 1:
                    raise ConflictError("Cannot remove the last Organization Owner.")

            await AuditWriter.record(
                session,
                AuditEvent(
                    action="organizations.member.removed",
                    resource_type="organization_membership",
                    resource_id=str(target.id),
                    org_id=caller.org_id,
                    actor_user_id=caller.user_id,
                    ip_address=ip_address,
                    user_agent=user_agent,
                    details={"target_user_id": str(target_user_id)},
                ),
            )
            await session.delete(target)

    async def invite_member(
        self,
        caller: OrgCaller,
        *,
        email: str,
        role: Role,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> InvitationResponse:
        self.assert_permission(caller, Permission.MEMBERS_INVITE_REMOVE)
        if role not in ORG_ROLES or not can_manage_target_role(caller.role, role):
            raise PermissionDeniedError("Not permitted to invite with the requested role.")

        normalized_email = email.strip().lower()
        raw_token = generate_opaque_token(32)
        now = datetime.now(UTC)

        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            org = await OrganizationRepository.get_org_by_id(session, caller.org_id)
            if org is None:
                raise NotFoundError("Organization not found.")
            inv = OrganizationInvitation(
                id=uuid.uuid4(),
                org_id=caller.org_id,
                email=normalized_email,
                role=role.value,
                token_hash=sha256_hex(raw_token),
                invited_by_user_id=caller.user_id,
                expires_at=now + timedelta(days=7),
                created_at=now,
            )
            session.add(inv)
            await session.flush()
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="organizations.invitation.created",
                    resource_type="organization_invitation",
                    resource_id=str(inv.id),
                    org_id=caller.org_id,
                    actor_user_id=caller.user_id,
                    ip_address=ip_address,
                    user_agent=user_agent,
                    details={"role": role.value},
                ),
            )
            org_name = org.name

        await self._invitation_sender.send_org_invitation(
            to_email=normalized_email, org_name=org_name, role=role.value, token=raw_token
        )
        return InvitationResponse(
            id=inv.id,
            org_id=inv.org_id,
            email=inv.email,
            role=Role(inv.role),
            expires_at=inv.expires_at,
            accepted_at=inv.accepted_at,
            created_at=inv.created_at,
        )

    async def accept_invitation(
        self,
        *,
        user_id: uuid.UUID,
        user_email: str,
        token: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> OrgResponse:
        now = datetime.now(UTC)
        token_hash = sha256_hex(token.strip())

        async with user_session(self._session_factory, user_id=user_id) as session:
            row = await OrganizationRepository.lookup_invitation_by_hash(session, token_hash)
            if row is None or row.accepted_at is not None or row.expires_at <= now:
                raise DomainValidationError("Invalid or expired invitation token.")
            if row.email.lower() != user_email.strip().lower():
                raise PermissionDeniedError("Invitation was issued for a different email address.")
            target_org_id = row.org_id
            inv_id = row.id
            inv_role = row.role

        async with tenant_session(
            self._session_factory, org_id=target_org_id, user_id=user_id
        ) as session:
            inv = await OrganizationRepository.get_invitation_by_id(
                session, org_id=target_org_id, invitation_id=inv_id
            )
            if inv is None or inv.accepted_at is not None or inv.expires_at <= now:
                raise DomainValidationError("Invitation no longer valid.")

            existing = await OrganizationRepository.get_membership(
                session, org_id=target_org_id, user_id=user_id
            )
            if existing is not None:
                raise ConflictError("User is already a member of this organization.")

            inv.accepted_at = now
            session.add(
                OrganizationMembership(
                    id=uuid.uuid4(),
                    org_id=target_org_id,
                    user_id=user_id,
                    role=inv_role,
                    status="active",
                    invited_by_user_id=inv.invited_by_user_id,
                    created_at=now,
                )
            )
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="organizations.invitation.accepted",
                    resource_type="organization_invitation",
                    resource_id=str(inv.id),
                    org_id=target_org_id,
                    actor_user_id=user_id,
                    ip_address=ip_address,
                    user_agent=user_agent,
                    details={"role": inv_role},
                ),
            )
            org = await OrganizationRepository.get_org_by_id(session, target_org_id)
            if org is None:
                raise NotFoundError("Organization not found.")
            return _to_org_response(org, role=Role(inv_role))

    async def create_api_key(
        self,
        caller: OrgCaller,
        *,
        name: str,
        scopes: list[str],
        expires_in_days: int,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> ApiKeyCreateResponse:
        self.assert_permission(caller, Permission.API_KEYS_MANAGE)
        caller_allowed = {p.value for p in effective_permissions(caller.role)}
        requested = set(scopes)
        if not requested.issubset(caller_allowed):
            raise PermissionDeniedError("Requested API key scopes exceed caller permissions.")

        plaintext, prefix, key_hash = generate_api_key()
        now = datetime.now(UTC)

        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            record = ApiKey(
                id=uuid.uuid4(),
                org_id=caller.org_id,
                created_by_user_id=caller.user_id,
                name=name.strip(),
                key_prefix=prefix,
                key_hash=key_hash,
                scopes_json=sorted(requested),
                expires_at=now + timedelta(days=expires_in_days),
                created_at=now,
            )
            session.add(record)
            await session.flush()
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="organizations.api_key.created",
                    resource_type="api_key",
                    resource_id=str(record.id),
                    org_id=caller.org_id,
                    actor_user_id=caller.user_id,
                    ip_address=ip_address,
                    user_agent=user_agent,
                    details={"key_prefix": prefix, "scopes": sorted(requested)},
                ),
            )
            return ApiKeyCreateResponse(
                **_to_api_key_response(record).model_dump(),
                plaintext_key=plaintext,
            )

    async def list_api_keys(self, caller: OrgCaller) -> list[ApiKeyResponse]:
        self.assert_permission(caller, Permission.API_KEYS_READ)
        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            keys = await OrganizationRepository.list_api_keys(session, org_id=caller.org_id)
            if caller.role == Role.SECURITY_ANALYST:
                keys = [k for k in keys if k.created_by_user_id == caller.user_id]
            return [_to_api_key_response(k) for k in keys]

    async def revoke_api_key(
        self,
        caller: OrgCaller,
        *,
        key_id: uuid.UUID,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> None:
        self.assert_permission(caller, Permission.API_KEYS_MANAGE)
        now = datetime.now(UTC)
        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            key = await OrganizationRepository.get_api_key_by_id(
                session, org_id=caller.org_id, key_id=key_id
            )
            if key is None:
                raise NotFoundError("API key not found.")
            key.revoked_at = now
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="organizations.api_key.revoked",
                    resource_type="api_key",
                    resource_id=str(key.id),
                    org_id=caller.org_id,
                    actor_user_id=caller.user_id,
                    ip_address=ip_address,
                    user_agent=user_agent,
                ),
            )

    async def list_audit_logs(
        self,
        caller: OrgCaller,
        *,
        cursor: str | None = None,
        limit: int = 50,
    ) -> PaginatedResponse[AuditLogResponse]:
        self.assert_permission(caller, Permission.AUDIT_LOGS_READ)
        cursor_ts: datetime | None = None
        cursor_id: uuid.UUID | None = None
        if cursor:
            try:
                c = decode_cursor(cursor)
                cursor_ts = datetime.fromisoformat(str(c["created_at"]))
                cursor_id = uuid.UUID(str(c["id"]))
            except Exception as exc:
                raise DomainValidationError("Invalid pagination cursor.") from exc

        async with tenant_session(
            self._session_factory, org_id=caller.org_id, user_id=caller.user_id
        ) as session:
            rows = await OrganizationRepository.list_audit_logs(
                session,
                org_id=caller.org_id,
                limit=limit,
                cursor_created_at=cursor_ts,
                cursor_id=cursor_id,
            )

        has_more = len(rows) > limit
        page = rows[:limit]
        next_cursor = (
            encode_cursor({"created_at": page[-1].created_at.isoformat(), "id": str(page[-1].id)})
            if has_more and page
            else None
        )
        items = [
            AuditLogResponse(
                id=r.id,
                org_id=r.org_id,
                actor_user_id=r.actor_user_id,
                actor_api_key_id=r.actor_api_key_id,
                actor_type=r.actor_type,
                action=r.action,
                resource_type=r.resource_type,
                resource_id=r.resource_id,
                ip_address=str(r.ip_address) if r.ip_address else None,
                outcome=r.outcome,
                details_json=r.details_json,
                created_at=r.created_at,
            )
            for r in page
        ]
        return PaginatedResponse(items=items, next_cursor=next_cursor, has_more=has_more)


class PlatformAdminService:
    """SaaS-only Super Administrator service operating strictly outside org tenant scope."""

    def __init__(
        self,
        *,
        settings: Settings,
        session_factory: async_sessionmaker[AsyncSession],
        redis_client: RedisClient,
    ) -> None:
        self._settings = settings
        self._session_factory = session_factory
        self._redis = redis_client

    def _require_saas(self) -> None:
        if self._settings.deployment_mode != DeploymentMode.SAAS:
            raise NotFoundError("Platform administration API is only enabled in SaaS mode.")

    async def list_orgs(self) -> list[OrgResponse]:
        self._require_saas()
        async with self._session_factory() as session, session.begin():
            await session.execute(text("SELECT set_config('app.platform_admin_op', 'true', true)"))
            orgs = await OrganizationRepository.list_all_orgs_admin(session)
            return [_to_org_response(o) for o in orgs]

    async def set_org_status(
        self, *, actor_user_id: uuid.UUID, org_id: uuid.UUID, status_val: str
    ) -> OrgResponse:
        self._require_saas()
        async with self._session_factory() as session, session.begin():
            await session.execute(text("SELECT set_config('app.platform_admin_op', 'true', true)"))
            org = await OrganizationRepository.get_org_by_id(session, org_id)
            if org is None:
                raise NotFoundError("Organization not found.")
            org.status = status_val
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="platform.org.status_changed",
                    resource_type="organization",
                    resource_id=str(org.id),
                    org_id=None,
                    actor_user_id=actor_user_id,
                    details={"target_org_id": str(org.id), "status": status_val},
                ),
            )
            return _to_org_response(org)

    async def set_org_quotas(
        self, *, actor_user_id: uuid.UUID, org_id: uuid.UUID, max_concurrent_scans: int
    ) -> OrgResponse:
        self._require_saas()
        async with self._session_factory() as session, session.begin():
            await session.execute(text("SELECT set_config('app.platform_admin_op', 'true', true)"))
            org = await OrganizationRepository.get_org_by_id(session, org_id)
            if org is None:
                raise NotFoundError("Organization not found.")
            org.max_concurrent_scans = max_concurrent_scans
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="platform.org.quotas_updated",
                    resource_type="organization",
                    resource_id=str(org.id),
                    org_id=None,
                    actor_user_id=actor_user_id,
                    details={
                        "target_org_id": str(org.id),
                        "max_concurrent_scans": max_concurrent_scans,
                    },
                ),
            )
            return _to_org_response(org)

    async def set_global_kill_switch(
        self, *, actor_user_id: uuid.UUID, paused: bool
    ) -> dict[str, bool]:
        self._require_saas()
        await self._redis.client.set(global_key("kill_switch", "paused"), "1" if paused else "0")
        async with self._session_factory() as session, session.begin():
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="platform.kill_switch.toggled",
                    resource_type="platform",
                    org_id=None,
                    actor_user_id=actor_user_id,
                    details={"paused": paused},
                ),
            )
        return {"paused": paused}

    async def list_platform_audit_logs(self, *, limit: int = 50) -> list[AuditLogResponse]:
        self._require_saas()
        async with self._session_factory() as session, session.begin():
            await session.execute(text("SELECT set_config('app.platform_admin_op', 'true', true)"))
            rows = await OrganizationRepository.list_audit_logs(session, org_id=None, limit=limit)
            return [
                AuditLogResponse(
                    id=r.id,
                    org_id=r.org_id,
                    actor_user_id=r.actor_user_id,
                    actor_api_key_id=r.actor_api_key_id,
                    actor_type=r.actor_type,
                    action=r.action,
                    resource_type=r.resource_type,
                    resource_id=r.resource_id,
                    ip_address=str(r.ip_address) if r.ip_address else None,
                    outcome=r.outcome,
                    details_json=r.details_json,
                    created_at=r.created_at,
                )
                for r in rows
            ]
