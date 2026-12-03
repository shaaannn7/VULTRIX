"""Security tests for scoped API keys, rate limiter, and append-only audit logs."""

from __future__ import annotations

import uuid
from typing import Any

import psycopg
import pytest

pytestmark = pytest.mark.security


async def test_login_routes_removed_and_workspace_accessible_directly(
    app_ctx: dict[str, Any],
) -> None:
    client = app_ctx["client"]

    # Auth login/register endpoints do not exist
    assert (await client.post("/api/v1/auth/login", json={})).status_code == 404
    assert (await client.post("/api/v1/auth/register", json={})).status_code == 404

    # Default workspace operator and default organization are immediately available
    me = await client.get("/api/v1/users/me")
    assert me.status_code == 200
    assert me.json()["email"] == "operator@vultrix.local"

    orgs = await client.get("/api/v1/orgs")
    assert orgs.status_code == 200
    assert len(orgs.json()) >= 1


async def test_api_key_scoping_and_revocation(app_ctx: dict[str, Any]) -> None:
    client = app_ctx["client"]
    org = (
        await client.post(
            "/api/v1/orgs",
            json={"name": "Key Scope Org", "slug": f"key-scope-{uuid.uuid4().hex[:6]}"},
        )
    ).json()
    org_id = org["id"]

    # Read-only API key cannot delete org or create more keys or update settings
    ro_key = (
        await client.post(
            f"/api/v1/orgs/{org_id}/api-keys",
            json={"name": "RO Key", "scopes": ["org:read"], "expires_in_days": 30},
        )
    ).json()
    ro_headers = {"X-API-Key": ro_key["plaintext_key"]}

    assert (await client.get(f"/api/v1/orgs/{org_id}", headers=ro_headers)).status_code == 200
    assert (
        await client.patch(f"/api/v1/orgs/{org_id}", json={"name": "Blocked"}, headers=ro_headers)
    ).status_code == 403
    assert (await client.delete(f"/api/v1/orgs/{org_id}", headers=ro_headers)).status_code == 403

    # Malformed API key fails 401
    assert (
        await client.get(f"/api/v1/orgs/{org_id}", headers={"X-API-Key": "bad-prefix"})
    ).status_code == 401

    # Revoking key immediately rejects subsequent calls
    assert (
        await client.delete(f"/api/v1/orgs/{org_id}/api-keys/{ro_key['id']}")
    ).status_code == 204
    assert (await client.get(f"/api/v1/orgs/{org_id}", headers=ro_headers)).status_code == 401


async def test_audit_log_is_append_only_at_database_layer(
    app_ctx: dict[str, Any], pg_cluster: dict[str, str]
) -> None:
    """UPDATE and DELETE on audit_logs must fail for both vultrix_app and vultrix_migrator."""
    client = app_ctx["client"]

    org = (
        await client.post(
            "/api/v1/orgs",
            json={"name": "Audit Org", "slug": f"audit-org-{uuid.uuid4().hex[:6]}"},
        )
    ).json()

    # App user role lacks UPDATE/DELETE grants and hits immutable trigger
    with (
        psycopg.connect(pg_cluster["app_sync_url"], autocommit=True) as conn,
        pytest.raises(psycopg.errors.InsufficientPrivilege),
        conn.transaction(),
    ):
        conn.execute("SELECT set_config('app.current_org_id', %s, true)", (org["id"],))
        conn.execute(
            "UPDATE audit_logs SET outcome = 'tampered' WHERE org_id = %s",
            (org["id"],),
        )

    # Even vultrix_migrator (table owner) is blocked by BEFORE UPDATE OR DELETE trigger
    with psycopg.connect(pg_cluster["migrator_sync_url"], autocommit=True) as conn:
        with (
            pytest.raises(psycopg.errors.InsufficientPrivilege, match="append-only"),
            conn.transaction(),
        ):
            conn.execute("DELETE FROM audit_logs WHERE org_id = %s", (org["id"],))
        with (
            pytest.raises(psycopg.errors.InsufficientPrivilege, match="append-only"),
            conn.transaction(),
        ):
            conn.execute(
                "UPDATE audit_logs SET action = 'tampered' WHERE org_id = %s",
                (org["id"],),
            )
