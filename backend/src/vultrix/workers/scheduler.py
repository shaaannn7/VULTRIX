"""Postgres advisory-locked scheduler daemon (foundation for Phases 2-5 schedules)."""

from __future__ import annotations

import asyncio
import signal

import structlog
from sqlalchemy import text

from vultrix.core.config import get_settings
from vultrix.core.db import Database
from vultrix.core.telemetry import configure_logging

logger = structlog.get_logger(__name__)
SCHEDULER_LOCK_ID = 784321001


async def run_scheduler_tick(db: Database) -> bool:
    """Acquire non-blocking Postgres advisory lock for singleton scheduler leadership."""
    async with db.engine.connect() as conn:
        res = await conn.execute(
            text("SELECT pg_try_advisory_lock(:lock_id)"),
            {"lock_id": SCHEDULER_LOCK_ID},
        )
        acquired = bool(res.scalar_one())
        if acquired:
            logger.debug("scheduler.tick.leader")
            await conn.execute(
                text("SELECT pg_advisory_unlock(:lock_id)"),
                {"lock_id": SCHEDULER_LOCK_ID},
            )
        return acquired


async def scheduler_loop() -> None:
    cfg = get_settings()
    configure_logging(level=cfg.log_level, log_format=cfg.log_format)
    db = Database(cfg.database_url)
    stop_event = asyncio.Event()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop_event.set)

    logger.info("scheduler.started")
    try:
        while not stop_event.is_set():
            await run_scheduler_tick(db)
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=15.0)
            except TimeoutError:
                continue
    finally:
        await db.dispose()
        logger.info("scheduler.stopped")


if __name__ == "__main__":
    asyncio.run(scheduler_loop())
