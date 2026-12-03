"""FastAPI application factory for VULTRIX modular monolith."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import TYPE_CHECKING, Any

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from vultrix import __version__
from vultrix.core.config import Settings, get_settings
from vultrix.core.crypto import EnvelopeCipher, EnvMasterKeyBackend
from vultrix.core.db import Database
from vultrix.core.errors import ProblemDetails, install_error_handlers
from vultrix.core.events import EventBus
from vultrix.core.redis import RedisClient
from vultrix.core.telemetry import TelemetryMiddleware, configure_logging, metrics_response
from vultrix.deps import LoggingInvitationSink, resolve_org_caller, resolve_user_principal
from vultrix.modules.identity import IdentityService
from vultrix.modules.identity import router as identity_router
from vultrix.modules.organizations import (
    InvitationSender,
    OrganizationService,
    PlatformAdminService,
    admin_router,
)
from vultrix.modules.organizations import router as organizations_router

if TYPE_CHECKING:
    from collections.abc import AsyncIterator


def create_app(
    settings: Settings | None = None,
    *,
    invitation_sender: InvitationSender | None = None,
    seed_defaults: bool = True,
) -> FastAPI:
    """Construct configured FastAPI application instance."""
    cfg = settings or get_settings()
    configure_logging(level=cfg.log_level, log_format=cfg.log_format)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        db = Database(
            cfg.database_url,
            pool_size=cfg.db_pool_size,
            max_overflow=cfg.db_max_overflow,
        )
        redis_client = RedisClient(cfg.redis_url)
        kms = EnvMasterKeyBackend(
            cfg.kms_master_key_b64.get_secret_value(),
            key_version=cfg.kms_key_version,
        )
        cipher = EnvelopeCipher(kms)
        sink = LoggingInvitationSink()

        identity_service = IdentityService(session_factory=db.session_factory)
        org_service = OrganizationService(
            settings=cfg,
            session_factory=db.session_factory,
            user_directory=identity_service,
            invitation_sender=invitation_sender or sink,
        )
        platform_admin_service = PlatformAdminService(
            settings=cfg,
            session_factory=db.session_factory,
            redis_client=redis_client,
        )

        if seed_defaults:
            operator = await identity_service.ensure_default_operator()
            await org_service.ensure_default_org(operator.user_id)

        app.state.settings = cfg
        app.state.db = db
        app.state.redis = redis_client
        app.state.cipher = cipher
        app.state.event_bus = EventBus()
        app.state.identity_service = identity_service
        app.state.organization_service = org_service
        app.state.platform_admin_service = platform_admin_service
        app.state.resolve_user_principal = resolve_user_principal
        app.state.resolve_org_caller = resolve_org_caller

        try:
            yield
        finally:
            await redis_client.close()
            await db.dispose()

    app = FastAPI(
        title="VULTRIX API",
        version=__version__,
        description="VULTRIX — Discover. Analyze. Secure.",
        openapi_url="/api/v1/openapi.json",
        docs_url="/api/v1/docs",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.api_cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_middleware(TelemetryMiddleware)
    install_error_handlers(app)

    @app.get("/health/live", tags=["Health"])
    async def health_live() -> dict[str, str]:
        return {"status": "ok", "version": __version__}

    @app.get("/health/ready", tags=["Health"])
    async def health_ready(request: Request) -> Any:
        db: Database = request.app.state.db
        redis_client: RedisClient = request.app.state.redis
        checks: dict[str, bool] = {"postgres": False, "redis": False}
        try:
            async with db.engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
            checks["postgres"] = True
        except Exception:
            checks["postgres"] = False

        try:
            checks["redis"] = await redis_client.ping()
        except Exception:
            checks["redis"] = False

        if not all(checks.values()):
            problem = ProblemDetails(
                type="https://vultrix.dev/errors/dependency-unavailable",
                title="Service dependency unavailable",
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Readiness check failed: {checks}",
                instance="/health/ready",
            )
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content=problem.model_dump(exclude_none=True),
                media_type="application/problem+json",
            )
        return {"status": "ready", "checks": checks}

    @app.get("/metrics", include_in_schema=False)
    async def prometheus_metrics() -> Any:
        return metrics_response()

    app.include_router(identity_router, prefix="/api/v1")
    app.include_router(organizations_router, prefix="/api/v1")
    app.include_router(admin_router, prefix="/api/v1")

    return app
