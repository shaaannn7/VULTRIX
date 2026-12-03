"""Redis client, tenant-prefixed key helpers, and atomic rate limiting."""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from redis.asyncio import Redis

if TYPE_CHECKING:
    from uuid import UUID

_SLIDING_WINDOW_LUA = """
local current = redis.call('INCR', KEYS[1])
if tonumber(current) == 1 then
    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
local ttl = redis.call('TTL', KEYS[1])
return {current, ttl}
"""


@dataclass(frozen=True, slots=True)
class RateLimitResult:
    allowed: bool
    current_count: int
    retry_after_seconds: int


def tenant_key(org_id: UUID, namespace: str, key: str) -> str:
    """Enforce strict `vultrix:org:{org_id}:...` Redis key namespacing."""
    safe_ns = namespace.replace(":", "_")
    return f"vultrix:org:{org_id}:{safe_ns}:{key}"


def global_key(namespace: str, key: str) -> str:
    """Create non-tenant platform Redis key (auth throttling, kill switches)."""
    safe_ns = namespace.replace(":", "_")
    return f"vultrix:global:{safe_ns}:{key}"


class RedisClient:
    """Async Redis wrapper with atomic rate limiting."""

    def __init__(self, url: str) -> None:
        self.client: Redis[str] = Redis.from_url(url, decode_responses=True)

    async def ping(self) -> bool:
        return bool(await self.client.ping())

    async def close(self) -> None:
        await self.client.aclose()  # type: ignore[attr-defined]

    async def check_rate_limit(
        self,
        key: str,
        *,
        max_attempts: int,
        window_seconds: int,
    ) -> RateLimitResult:
        """Increment counter atomically and return whether request is permitted."""
        res: list[Any] = await self.client.eval(  # type: ignore[no-untyped-call]
            _SLIDING_WINDOW_LUA, 1, key, window_seconds
        )
        count = int(res[0])
        ttl = max(1, int(res[1]))
        return RateLimitResult(
            allowed=count <= max_attempts,
            current_count=count,
            retry_after_seconds=ttl,
        )

    async def reset_key(self, key: str) -> None:
        await self.client.delete(key)
