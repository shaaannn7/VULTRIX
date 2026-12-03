"""Repository data access for the identity directory module."""

from __future__ import annotations

from typing import TYPE_CHECKING

from sqlalchemy import select

from vultrix.modules.identity.models import User

if TYPE_CHECKING:
    from uuid import UUID

    from sqlalchemy.ext.asyncio import AsyncSession


class IdentityRepository:
    """Data-access layer for workspace operator and member user records."""

    @staticmethod
    async def get_user_by_id(session: AsyncSession, user_id: UUID) -> User | None:
        res = await session.execute(select(User).where(User.id == user_id))
        return res.scalar_one_or_none()

    @staticmethod
    async def get_user_by_email(session: AsyncSession, email: str) -> User | None:
        normalized = email.strip().lower()
        res = await session.execute(select(User).where(User.email == normalized))
        return res.scalar_one_or_none()

    @staticmethod
    async def get_users_by_ids(session: AsyncSession, user_ids: list[UUID]) -> list[User]:
        if not user_ids:
            return []
        res = await session.execute(select(User).where(User.id.in_(user_ids)))
        return list(res.scalars().all())
