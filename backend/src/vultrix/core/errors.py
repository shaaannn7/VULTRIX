"""RFC 9457 Problem Details error hierarchy and FastAPI handlers."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException


class ProblemDetails(BaseModel):
    """RFC 9457 Problem Details payload."""

    type: str
    title: str
    status: int
    detail: str | None = None
    instance: str | None = None
    request_id: str | None = None
    extra: dict[str, Any] | None = None


class AppError(Exception):
    """Base domain/application error translated to RFC 9457 responses."""

    status_code: int = status.HTTP_500_INTERNAL_SERVER_ERROR
    error_type: str = "https://vultrix.dev/errors/internal"
    title: str = "Internal server error"

    def __init__(
        self,
        detail: str | None = None,
        *,
        extra: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detail or self.title)
        self.detail = detail
        self.extra = extra
        self.headers = headers or {}


class AuthenticationError(AppError):
    status_code = status.HTTP_401_UNAUTHORIZED
    error_type = "https://vultrix.dev/errors/authentication-failed"
    title = "Authentication failed"


class PermissionDeniedError(AppError):
    status_code = status.HTTP_403_FORBIDDEN
    error_type = "https://vultrix.dev/errors/permission-denied"
    title = "Permission denied"


class NotFoundError(AppError):
    status_code = status.HTTP_404_NOT_FOUND
    error_type = "https://vultrix.dev/errors/not-found"
    title = "Resource not found"


class ConflictError(AppError):
    status_code = status.HTTP_409_CONFLICT
    error_type = "https://vultrix.dev/errors/conflict"
    title = "Resource conflict"


class DomainValidationError(AppError):
    status_code = 422
    error_type = "https://vultrix.dev/errors/validation-error"
    title = "Validation error"


class RateLimitedError(AppError):
    status_code = status.HTTP_429_TOO_MANY_REQUESTS
    error_type = "https://vultrix.dev/errors/rate-limited"
    title = "Too many requests"

    def __init__(self, detail: str, *, retry_after: int) -> None:
        super().__init__(
            detail,
            extra={"retry_after_seconds": retry_after},
            headers={"Retry-After": str(retry_after)},
        )


def _request_id(request: Request) -> str | None:
    rid = getattr(request.state, "request_id", None)
    return str(rid) if rid is not None else None


def install_error_handlers(app: FastAPI) -> None:
    """Register RFC 9457 Problem Details handlers on FastAPI app."""

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        payload = ProblemDetails(
            type=exc.error_type,
            title=exc.title,
            status=exc.status_code,
            detail=exc.detail,
            instance=str(request.url.path),
            request_id=_request_id(request),
            extra=exc.extra,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content=payload.model_dump(exclude_none=True),
            media_type="application/problem+json",
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        payload = ProblemDetails(
            type="https://vultrix.dev/errors/request-validation",
            title="Request validation failed",
            status=422,
            detail="One or more request fields failed validation.",
            instance=str(request.url.path),
            request_id=_request_id(request),
            extra={"errors": exc.errors()},
        )
        return JSONResponse(
            status_code=422,
            content=payload.model_dump(exclude_none=True),
            media_type="application/problem+json",
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        # Handle Starlette HTTPExceptions gracefully if raised internally
        from starlette.exceptions import HTTPException as StarletteHTTPExc

        if isinstance(exc, StarletteHTTPExc):
            http_exc: StarletteHTTPExc = exc
            payload = ProblemDetails(
                type="https://vultrix.dev/errors/http",
                title=str(http_exc.detail or "HTTP error"),
                status=http_exc.status_code,
                detail=str(http_exc.detail) if http_exc.detail else None,
                instance=str(request.url.path),
                request_id=_request_id(request),
            )
            return JSONResponse(
                status_code=http_exc.status_code,
                content=payload.model_dump(exclude_none=True),
                media_type="application/problem+json",
            )
        payload = ProblemDetails(
            type="https://vultrix.dev/errors/internal",
            title="Internal server error",
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An unexpected internal error occurred.",
            instance=str(request.url.path),
            request_id=_request_id(request),
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=payload.model_dump(exclude_none=True),
            media_type="application/problem+json",
        )


__all__ = [
    "AppError",
    "AuthenticationError",
    "ConflictError",
    "DomainValidationError",
    "NotFoundError",
    "PermissionDeniedError",
    "ProblemDetails",
    "RateLimitedError",
    "StarletteHTTPException",
    "install_error_handlers",
]
