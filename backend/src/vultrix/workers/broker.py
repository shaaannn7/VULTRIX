"""Dramatiq broker setup and Phase 1 worker health task."""

from __future__ import annotations

import dramatiq
from dramatiq.brokers.redis import RedisBroker

from vultrix.core.config import get_settings


def configure_broker(redis_url: str | None = None) -> RedisBroker:
    """Configure Dramatiq Redis broker with reliable ack semantics."""
    url = redis_url or get_settings().redis_url
    broker = RedisBroker(url=url)  # type: ignore[no-untyped-call]
    dramatiq.set_broker(broker)
    return broker


configure_broker()


@dramatiq.actor(queue_name="default", max_retries=3)
def worker_heartbeat(nonce: str) -> str:
    """Minimal worker heartbeat task used to validate broker connectivity."""
    return f"ack:{nonce}"
