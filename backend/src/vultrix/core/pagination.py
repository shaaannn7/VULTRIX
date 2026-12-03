"""Opaque keyset cursor pagination utilities."""

from __future__ import annotations

import base64
import json
from typing import Any

from pydantic import BaseModel


class PaginatedResponse[T](BaseModel):
    """Standard cursor-paginated list response."""

    items: list[T]
    next_cursor: str | None = None
    has_more: bool = False


def encode_cursor(payload: dict[str, Any]) -> str:
    """Encode cursor dictionary into URL-safe base64 string."""
    raw = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def decode_cursor(cursor: str) -> dict[str, Any]:
    """Decode opaque cursor back into dictionary; raises ValueError if malformed."""
    padded = cursor + "=" * (-len(cursor) % 4)
    raw = base64.urlsafe_b64decode(padded.encode("ascii"))
    data = json.loads(raw.decode("utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Cursor payload must be an object")
    return data
