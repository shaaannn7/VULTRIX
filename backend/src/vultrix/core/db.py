"""Async SQLAlchemy 2 engine, session lifecycle, and fail-closed PostgreSQL RLS binding."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import TYPE_CHECKING

from sqlalchemy import MetaData, text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

if TYPE_CHECKING:
    from collections.abc import AsyncIterator
    from uuid import UUID

NAMING_CONVENTION: dict[str, str] = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    """Shared SQLAlchemy declarative base with deterministic constraint naming."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class Database:
    """Holds async engine and session factory."""

    def __init__(self, dsn: str, *, pool_size: int = 10, max_overflow: int = 20) -> None:
        self.engine: AsyncEngine = create_async_engine(
            dsn,
            pool_size=pool_size,
            max_overflow=max_overflow,
            pool_pre_ping=True,
        )
        self.session_factory: async_sessionmaker[AsyncSession] = async_sessionmaker(
            self.engine,
            expire_on_commit=False,
            autoflush=False,
        )

    async def dispose(self) -> None:
        await self.engine.dispose()


async def bind_rls_context(
    session: AsyncSession,
    *,
    org_id: UUID | None,
    user_id: UUID | None = None,
) -> None:
    """Bind transaction-local PostgreSQL RLS GUCs via SET LOCAL (`is_local=true`)."""
    await session.execute(
        text("SELECT set_config('app.current_org_id', :org_id, true)"),
        {"org_id": str(org_id) if org_id is not None else ""},
    )
    await session.execute(
        text("SELECT set_config('app.current_user_id', :user_id, true)"),
        {"user_id": str(user_id) if user_id is not None else ""},
    )


@asynccontextmanager
async def tenant_session(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    org_id: UUID,
    user_id: UUID | None = None,
) -> AsyncIterator[AsyncSession]:
    """Open an atomic transaction scoped strictly to `org_id` via PostgreSQL RLS."""
    async with session_factory() as session, session.begin():
        await bind_rls_context(session, org_id=org_id, user_id=user_id)
        yield session


@asynccontextmanager
async def user_session(
    session_factory: async_sessionmaker[AsyncSession],
    *,
    user_id: UUID | None = None,
) -> AsyncIterator[AsyncSession]:
    """Open an atomic transaction without org context (auth, org list/create)."""
    async with session_factory() as session, session.begin():
        await bind_rls_context(session, org_id=None, user_id=user_id)
        yield session


@asynccontextmanager
async def platform_session(
    session_factory: async_sessionmaker[AsyncSession],
) -> AsyncIterator[AsyncSession]:
    """Open an atomic transaction with zero tenant or user RLS binding."""
    async with session_factory() as session, session.begin():
        await bind_rls_context(session, org_id=None, user_id=None)
        yield session
