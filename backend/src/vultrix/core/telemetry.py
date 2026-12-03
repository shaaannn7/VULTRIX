"""Structured JSON logging with secret scrubbing, Prometheus metrics, and request correlation."""

from __future__ import annotations

import logging
import time
import uuid
from typing import TYPE_CHECKING, Any

import structlog
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

if TYPE_CHECKING:
    from fastapi import Request

_REDACTED_KEYS = frozenset(
    {
        "password",
        "password_hash",
        "token",
        "refresh_token",
        "access_token",
        "authorization",
        "x-api-key",
        "api_key",
        "secret",
        "mfa_secret",
        "totp_code",
        "kms_master_key_b64",
    }
)

HTTP_REQUESTS_TOTAL = Counter(
    "vultrix_http_requests_total",
    "Total HTTP requests processed",
    ["method", "path", "status"],
)
HTTP_REQUEST_DURATION = Histogram(
    "vultrix_http_request_duration_seconds",
    "HTTP request latency in seconds",
    ["method", "path"],
)


def _scrub_secrets(_logger: Any, _method_name: str, event_dict: dict[str, Any]) -> dict[str, Any]:
    """Ensure sensitive fields are never emitted in structured logs."""
    for k in list(event_dict.keys()):
        if k.lower() in _REDACTED_KEYS:
            event_dict[k] = "[REDACTED]"
    return event_dict


def configure_logging(*, level: str = "INFO", log_format: str = "json") -> None:
    """Configure structlog JSON or console output."""
    processors: list[Any] = [
        structlog.contextvars.merge_contextvars,
        structlog.processors.add_log_level,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
        _scrub_secrets,
        structlog.processors.format_exc_info,
    ]
    if log_format == "json":
        processors.append(structlog.processors.JSONRenderer())
    else:
        processors.append(structlog.dev.ConsoleRenderer())

    structlog.configure(
        processors=processors,
        wrapper_class=structlog.make_filtering_bound_logger(
            getattr(logging, level.upper(), logging.INFO)
        ),
        cache_logger_on_first_use=True,
    )


class TelemetryMiddleware(BaseHTTPMiddleware):
    """Attach `request_id`, structured log context, and Prometheus timing metrics."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        request_id = request.headers.get("X-Request-ID") or f"req_{uuid.uuid4().hex[:16]}"
        request.state.request_id = request_id
        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(
            request_id=request_id,
            method=request.method,
            path=request.url.path,
        )

        start = time.perf_counter()
        response = await call_next(request)
        elapsed = time.perf_counter() - start

        route = request.scope.get("route")
        path_template = route.path if route is not None else request.url.path
        HTTP_REQUESTS_TOTAL.labels(
            method=request.method,
            path=path_template,
            status=str(response.status_code),
        ).inc()
        HTTP_REQUEST_DURATION.labels(method=request.method, path=path_template).observe(elapsed)
        response.headers["X-Request-ID"] = request_id
        return response


def metrics_response() -> Response:
    """Return Prometheus metrics response."""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
