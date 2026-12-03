"""Integration tests for organizations, invitations, RBAC endpoints, SaaS admin, and ops."""

from __future__ import annotations

import uuid
from typing import Any

import psycopg
import pytest

from vultrix.core.config import DeploymentMode
from vultrix.core.db import Database
from vultrix.main import create_app
from vultrix.modules.organizations import OrgCaller, Role
from vultrix.workers.broker import worker_heartbeat
from vultrix.workers.scheduler import run_scheduler_tick

pytestmark = pytest.mark.integration


async def test_org_invitations_rbac_last_owner_and_audit_pagination(
    app_ctx: dict[str, Any],
) -> None:
    client = app_ctx["client"]
    app = app_ctx["app"]
    sink = app_ctx["sink"]

    dev_user = await app.state.identity_service.create_user(
        email=f"dev-{uuid.uuid4().hex[:6]}@example.com", full_name="Dev User"
    )
    sec_admin_user = await app.state.identity_service.create_user(
        email=f"secadmin-{uuid.uuid4().hex[:6]}@example.com", full_name="Sec Admin"
    )

    org = (
        await client.post(
            "/api/v1/orgs",
            json={"name": "Acme Sec", "slug": f"acme-sec-{uuid.uuid4().hex[:6]}"},
        )
    ).json()
    org_id = org["id"]
    owner_id = (await client.get("/api/v1/users/me")).json()["id"]

    # Invite developer & security_admin
    inv_dev = await client.post(
        f"/api/v1/orgs/{org_id}/invitations",
        json={"email": dev_user.email, "role": "developer"},
    )
    assert inv_dev.status_code == 201

    inv_sa = await client.post(
        f"/api/v1/orgs/{org_id}/invitations",
        json={"email": sec_admin_user.email, "role": "security_admin"},
    )
    assert inv_sa.status_code == 201

    # Wrong user trying to accept dev's invite is rejected
    with pytest.raises(Exception) as exc_info:
        await app.state.organization_service.accept_invitation(
            user_id=sec_admin_user.id,
            user_email=sec_admin_user.email,
            token=sink.invitation_tokens[dev_user.email],
        )
    assert "different email" in str(exc_info.value)

    # Correct users accept invitations
    await app.state.organization_service.accept_invitation(
        user_id=dev_user.id,
        user_email=dev_user.email,
        token=sink.invitation_tokens[dev_user.email],
    )
    await app.state.organization_service.accept_invitation(
        user_id=sec_admin_user.id,
        user_email=sec_admin_user.email,
        token=sink.invitation_tokens[sec_admin_user.email],
    )

    # Last owner invariant: owner cannot demote themselves while sole owner
    demote_self = await client.patch(
        f"/api/v1/orgs/{org_id}/members/{owner_id}",
        json={"role": "security_admin"},
    )
    assert demote_self.status_code == 409

    # Switch active principal resolver temporarily to test SecAdmin & Developer HTTP enforcement
    orig_org_resolver = app.state.resolve_org_caller
    try:

        async def as_sec_admin(oid: uuid.UUID, _req: Any) -> OrgCaller:
            return OrgCaller(
                org_id=oid,
                user_id=sec_admin_user.id,
                email=sec_admin_user.email,
                role=Role.SECURITY_ADMIN,
            )

        app.state.resolve_org_caller = as_sec_admin
        assert (
            await client.patch(f"/api/v1/orgs/{org_id}/members/{owner_id}", json={"role": "viewer"})
        ).status_code == 403
        assert (await client.delete(f"/api/v1/orgs/{org_id}")).status_code == 403
        assert (
            await client.patch(
                f"/api/v1/orgs/{org_id}", json={"branding_json": {"company": "MSSP Brand"}}
            )
        ).status_code == 200

        async def as_dev(oid: uuid.UUID, _req: Any) -> OrgCaller:
            return OrgCaller(
                org_id=oid,
                user_id=dev_user.id,
                email=dev_user.email,
                role=Role.DEVELOPER,
            )

        app.state.resolve_org_caller = as_dev
        assert (await client.get(f"/api/v1/orgs/{org_id}")).status_code == 200
        assert (await client.get(f"/api/v1/orgs/{org_id}/members")).status_code == 403
        assert (await client.get(f"/api/v1/orgs/{org_id}/audit-logs")).status_code == 403
    finally:
        app.state.resolve_org_caller = orig_org_resolver

    # Org internal_scan_allowed rejected when instance ALLOW_INTERNAL_SCANNING=false
    internal_denied = await client.patch(
        f"/api/v1/orgs/{org_id}", json={"internal_scan_allowed": True}
    )
    assert internal_denied.status_code == 403

    # Audit log pagination works cleanly
    page1 = await client.get(f"/api/v1/orgs/{org_id}/audit-logs?limit=2")
    assert page1.status_code == 200
    body1 = page1.json()
    assert len(body1["items"]) == 2
    assert body1["has_more"] is True
    page2 = await client.get(
        f"/api/v1/orgs/{org_id}/audit-logs?limit=2&cursor={body1['next_cursor']}"
    )
    assert page2.status_code == 200
    assert len(page2.json()["items"]) >= 1

    # Remove dev member, then owner deletes organization
    assert (await client.delete(f"/api/v1/orgs/{org_id}/members/{dev_user.id}")).status_code == 204
    assert (await client.delete(f"/api/v1/orgs/{org_id}")).status_code == 204


async def test_saas_super_admin_boundary_and_self_hosted_disablement(
    app_ctx: dict[str, Any], pg_cluster: dict[str, str], make_settings: Any
) -> None:
    client = app_ctx["client"]
    app = app_ctx["app"]

    org = (
        await client.post(
            "/api/v1/orgs",
            json={"name": "SaaS Customer", "slug": f"saas-cust-{uuid.uuid4().hex[:6]}"},
        )
    ).json()

    # Regular operator cannot hit /admin routes
    assert (await client.get("/api/v1/admin/orgs")).status_code == 403

    # Simulate promoted SaaS Super Administrator (outside org scope)
    sa = await app.state.identity_service.create_user(
        email=f"superop-{uuid.uuid4().hex[:6]}@example.com", full_name="SaaS Op"
    )
    with psycopg.connect(pg_cluster["migrator_sync_url"], autocommit=True) as conn:
        conn.execute("UPDATE users SET is_super_admin = true WHERE id = %s", (str(sa.id),))

    orig_principal = app.state.resolve_user_principal
    try:

        async def as_sa(_req: Any) -> tuple[uuid.UUID, str, bool]:
            return sa.id, sa.email, True

        app.state.resolve_user_principal = as_sa
        assert (await client.get("/api/v1/admin/orgs")).status_code == 200
        quota = await client.patch(
            f"/api/v1/admin/orgs/{org['id']}/quotas",
            json={"max_concurrent_scans": 25},
        )
        assert quota.status_code == 200
        assert quota.json()["max_concurrent_scans"] == 25

        ks = await client.post("/api/v1/admin/kill-switch", json={"paused": True})
        assert ks.status_code == 200 and ks.json()["paused"] is True

        plat_audit = await client.get("/api/v1/admin/audit-logs")
        assert plat_audit.status_code == 200
        assert all(row["org_id"] is None for row in plat_audit.json())

        # In self_hosted mode, /admin routes return 404
        sh_app = create_app(
            settings=make_settings(deployment_mode=DeploymentMode.SELF_HOSTED), seed_defaults=False
        )
        async with sh_app.router.lifespan_context(sh_app):
            sh_app.state.resolve_user_principal = as_sa
            from httpx import ASGITransport, AsyncClient

            async with AsyncClient(
                transport=ASGITransport(app=sh_app), base_url="http://testserver"
            ) as sh_client:
                resp = await sh_client.get("/api/v1/admin/orgs")
                assert resp.status_code == 404
    finally:
        app.state.resolve_user_principal = orig_principal


async def test_health_metrics_and_scheduler_advisory_lock(
    app_ctx: dict[str, Any], make_settings: Any
) -> None:
    client = app_ctx["client"]
    live = await client.get("/health/live")
    assert live.status_code == 200 and live.json()["status"] == "ok"

    ready = await client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["checks"] == {"postgres": True, "redis": True}

    metrics = await client.get("/metrics")
    assert metrics.status_code == 200
    assert "vultrix_http_requests_total" in metrics.text

    assert worker_heartbeat("ping") == "ack:ping"

    db = Database(make_settings().database_url)
    try:
        acquired = await run_scheduler_tick(db)
        assert acquired is True
    finally:
        await db.dispose()
