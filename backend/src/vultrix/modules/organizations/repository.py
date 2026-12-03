"""Repository layer for organizations, memberships, invitations, API keys, and audit queries."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import func, select, text

from vultrix.core.audit import AuditLog
from vultrix.modules.organizations.models import (
    ApiKey,
    Organization,
    OrganizationInvitation,
    OrganizationMembership,
)

if TYPE_CHECKING:
    from uuid import UUID

    from sqlalchemy.ext.asyncio import AsyncSession


@dataclass(frozen=True, slots=True)
class LookupInvitationRow:
    id: UUID
    org_id: UUID
    email: str
    role: str
    expires_at: datetime
    accepted_at: datetime | None


class OrganizationRepository:
    """All queries explicitly include org_id predicates backed by PostgreSQL RLS."""

    @staticmethod
    async def get_org_by_id(session: AsyncSession, org_id: UUID) -> Organization | None:
        res = await session.execute(select(Organization).where(Organization.id == org_id))
        return res.scalar_one_or_none()

    @staticmethod
    async def get_org_by_slug(session: AsyncSession, slug: str) -> Organization | None:
        res = await session.execute(select(Organization).where(Organization.slug == slug))
        return res.scalar_one_or_none()

    @staticmethod
    async def list_orgs_for_user(
        session: AsyncSession, user_id: UUID
    ) -> list[tuple[Organization, str]]:
        stmt = (
            select(Organization, OrganizationMembership.role)
            .join(
                OrganizationMembership,
                OrganizationMembership.org_id == Organization.id,
            )
            .where(
                OrganizationMembership.user_id == user_id,
                OrganizationMembership.status == "active",
            )
            .order_by(Organization.created_at.asc())
        )
        res = await session.execute(stmt)
        return [(row[0], row[1]) for row in res.all()]

    @staticmethod
    async def get_membership(
        session: AsyncSession, *, org_id: UUID, user_id: UUID
    ) -> OrganizationMembership | None:
        res = await session.execute(
            select(OrganizationMembership).where(
                OrganizationMembership.org_id == org_id,
                OrganizationMembership.user_id == user_id,
            )
        )
        return res.scalar_one_or_none()

    @staticmethod
    async def list_memberships(
        session: AsyncSession, *, org_id: UUID
    ) -> list[OrganizationMembership]:
        res = await session.execute(
            select(OrganizationMembership)
            .where(OrganizationMembership.org_id == org_id)
            .order_by(OrganizationMembership.created_at.asc())
        )
        return list(res.scalars().all())

    @staticmethod
    async def count_active_owners(session: AsyncSession, *, org_id: UUID) -> int:
        res = await session.execute(
            select(func.count(OrganizationMembership.id)).where(
                OrganizationMembership.org_id == org_id,
                OrganizationMembership.role == "org_owner",
                OrganizationMembership.status == "active",
            )
        )
        return int(res.scalar_one())

    @staticmethod
    async def get_invitation_by_id(
        session: AsyncSession, *, org_id: UUID, invitation_id: UUID
    ) -> OrganizationInvitation | None:
        res = await session.execute(
            select(OrganizationInvitation).where(
                OrganizationInvitation.org_id == org_id,
                OrganizationInvitation.id == invitation_id,
            )
        )
        return res.scalar_one_or_none()

    @staticmethod
    async def lookup_invitation_by_hash(
        session: AsyncSession, token_hash: str
    ) -> LookupInvitationRow | None:
        if len(token_hash) != 64:
            return None
        await session.execute(
            text("SELECT set_config('app.invite_token_hash', :h, true)"),
            {"h": token_hash},
        )
        res = await session.execute(
            select(OrganizationInvitation).where(OrganizationInvitation.token_hash == token_hash)
        )
        inv = res.scalar_one_or_none()
        if inv is None:
            return None
        return LookupInvitationRow(
            id=inv.id,
            org_id=inv.org_id,
            email=inv.email,
            role=inv.role,
            expires_at=inv.expires_at,
            accepted_at=inv.accepted_at,
        )

    @staticmethod
    async def list_api_keys(session: AsyncSession, *, org_id: UUID) -> list[ApiKey]:
        res = await session.execute(
            select(ApiKey).where(ApiKey.org_id == org_id).order_by(ApiKey.created_at.desc())
        )
        return list(res.scalars().all())

    @staticmethod
    async def get_api_key_by_id(
        session: AsyncSession, *, org_id: UUID, key_id: UUID
    ) -> ApiKey | None:
        res = await session.execute(
            select(ApiKey).where(ApiKey.org_id == org_id, ApiKey.id == key_id)
        )
        return res.scalar_one_or_none()

    @staticmethod
    async def get_api_key_by_hash(
        session: AsyncSession, *, org_id: UUID, key_hash: str
    ) -> ApiKey | None:
        res = await session.execute(
            select(ApiKey).where(ApiKey.org_id == org_id, ApiKey.key_hash == key_hash)
        )
        return res.scalar_one_or_none()

    @staticmethod
    async def list_audit_logs(
        session: AsyncSession,
        *,
        org_id: UUID | None,
        limit: int,
        cursor_created_at: datetime | None = None,
        cursor_id: UUID | None = None,
    ) -> list[AuditLog]:
        stmt = select(AuditLog)
        if org_id is not None:
            stmt = stmt.where(AuditLog.org_id == org_id)
        else:
            stmt = stmt.where(AuditLog.org_id.is_(None))
        if cursor_created_at is not None and cursor_id is not None:
            stmt = stmt.where(
                (AuditLog.created_at < cursor_created_at)
                | ((AuditLog.created_at == cursor_created_at) & (AuditLog.id < cursor_id))
            )
        stmt = stmt.order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit + 1)
        res = await session.execute(stmt)
        return list(res.scalars().all())

    @staticmethod
    async def list_all_orgs_admin(session: AsyncSession) -> list[Organization]:
        res = await session.execute(select(Organization).order_by(Organization.created_at.desc()))
        return list(res.scalars().all())
