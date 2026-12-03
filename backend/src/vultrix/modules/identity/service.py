"""Identity directory service (no login system; provides default workspace operator)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from vultrix.core.audit import ActorType, AuditEvent, AuditOutcome, AuditWriter
from vultrix.core.db import user_session
from vultrix.core.errors import ConflictError, NotFoundError
from vultrix.modules.identity.models import User
from vultrix.modules.identity.repository import IdentityRepository
from vultrix.modules.identity.schemas import (
    UserProfileResponse,
    UserSummary,
    WorkspacePrincipal,
)

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

DEFAULT_OPERATOR_ID = uuid.UUID("00000000-0000-0000-0000-000000000001")
DEFAULT_OPERATOR_EMAIL = "operator@vultrix.local"
DEFAULT_OPERATOR_NAME = "Workspace Operator"


def _to_profile(user: User) -> UserProfileResponse:
    return UserProfileResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        is_super_admin=user.is_super_admin,
        status=user.status,
        created_at=user.created_at,
    )


class IdentityService:
    """Manages workspace operator and directory user profiles without login auth."""

    def __init__(self, *, session_factory: async_sessionmaker[AsyncSession]) -> None:
        self._session_factory = session_factory

    async def ensure_default_operator(self) -> WorkspacePrincipal:
        """Idempotently ensure the default workspace operator record exists."""
        now = datetime.now(UTC)
        async with user_session(self._session_factory) as session:
            user = await IdentityRepository.get_user_by_id(session, DEFAULT_OPERATOR_ID)
            if user is None:
                user = await IdentityRepository.get_user_by_email(session, DEFAULT_OPERATOR_EMAIL)
            if user is None:
                user = User(
                    id=DEFAULT_OPERATOR_ID,
                    email=DEFAULT_OPERATOR_EMAIL,
                    full_name=DEFAULT_OPERATOR_NAME,
                    is_super_admin=False,
                    status="active",
                    created_at=now,
                    updated_at=now,
                )
                session.add(user)
                await session.flush()
            return WorkspacePrincipal(
                user_id=user.id,
                email=user.email,
                is_super_admin=user.is_super_admin,
            )

    async def get_default_principal(self) -> WorkspacePrincipal:
        return await self.ensure_default_operator()

    async def create_user(
        self,
        *,
        email: str,
        full_name: str,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> UserProfileResponse:
        normalized = email.strip().lower()
        now = datetime.now(UTC)
        async with user_session(self._session_factory) as session:
            existing = await IdentityRepository.get_user_by_email(session, normalized)
            if existing is not None:
                raise ConflictError("A user with that email already exists.")
            user = User(
                id=uuid.uuid4(),
                email=normalized,
                full_name=full_name.strip(),
                is_super_admin=False,
                status="active",
                created_at=now,
                updated_at=now,
            )
            session.add(user)
            await session.flush()
            await AuditWriter.record(
                session,
                AuditEvent(
                    action="identity.user.created",
                    resource_type="user",
                    resource_id=str(user.id),
                    actor_user_id=user.id,
                    actor_type=ActorType.SYSTEM,
                    ip_address=ip_address,
                    user_agent=user_agent,
                    outcome=AuditOutcome.SUCCESS,
                ),
            )
            return _to_profile(user)

    async def get_profile(self, user_id: uuid.UUID) -> UserProfileResponse:
        async with user_session(self._session_factory, user_id=user_id) as session:
            user = await IdentityRepository.get_user_by_id(session, user_id)
            if user is None:
                raise NotFoundError("User not found.")
            return _to_profile(user)

    async def update_profile(self, user_id: uuid.UUID, *, full_name: str) -> UserProfileResponse:
        async with user_session(self._session_factory, user_id=user_id) as session:
            user = await IdentityRepository.get_user_by_id(session, user_id)
            if user is None:
                raise NotFoundError("User not found.")
            user.full_name = full_name.strip()
            return _to_profile(user)

    async def lookup_users_by_ids(self, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, UserSummary]:
        async with user_session(self._session_factory) as session:
            users = await IdentityRepository.get_users_by_ids(session, user_ids)
            return {u.id: UserSummary(id=u.id, email=u.email, full_name=u.full_name) for u in users}
