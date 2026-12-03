"""Administrative CLI entrypoint (`vultrix-admin`)."""

from __future__ import annotations

import argparse
import asyncio
import uuid
from datetime import UTC, datetime

from sqlalchemy import select

from vultrix.core.config import get_settings
from vultrix.core.db import Database, user_session
from vultrix.modules.identity.models import User


async def _bootstrap_super_admin(email: str, full_name: str) -> None:
    cfg = get_settings()
    db = Database(cfg.database_url)
    try:
        async with user_session(db.session_factory) as session:
            norm = email.strip().lower()
            res = await session.execute(select(User).where(User.email == norm))
            existing = res.scalar_one_or_none()
            if existing is not None:
                existing.is_super_admin = True
            else:
                now = datetime.now(UTC)
                session.add(
                    User(
                        id=uuid.uuid4(),
                        email=norm,
                        full_name=full_name,
                        is_super_admin=True,
                        status="active",
                        created_at=now,
                        updated_at=now,
                    )
                )
    finally:
        await db.dispose()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="vultrix-admin")
    sub = parser.add_subparsers(dest="command", required=True)

    boot = sub.add_parser("bootstrap-super-admin", help="Create or promote a Super Admin user")
    boot.add_argument("--email", required=True)
    boot.add_argument("--full-name", default="Platform Operator")

    args = parser.parse_args(argv)
    if args.command == "bootstrap-super-admin":
        asyncio.run(_bootstrap_super_admin(args.email, args.full_name))
        print(f"Bootstrapped super admin {args.email}")
        return 0
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
