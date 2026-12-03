"""Security tests proving fail-closed PostgreSQL FORCE RLS and API cross-tenant isolation."""

from __future__ import annotations

import uuid
from typing import Any

import psycopg
import pytest

pytestmark = pytest.mark.security


async def test_raw_sql_rls_fails_closed_for_vultrix_app(
    app_ctx: dict[str, Any], pg_cluster: dict[str, str]
) -> None:
    """Direct SQL as vultrix_app (NOBYPASSRLS) must return 0 rows without matching org_id."""
    client = app_ctx["client"]
    app = app_ctx["app"]

    # Create User A + Org A (via API) and User B + Org B (via services)
    org_a = (
        await client.post(
            "/api/v1/orgs",
            json={"name": "Org Alpha", "slug": f"org-alpha-{uuid.uuid4().hex[:6]}"},
        )
    ).json()
    org_a_id = org_a["id"]

    user_b = await app.state.identity_service.create_user(
        email=f"rlsb-{uuid.uuid4().hex[:6]}@example.com", full_name="User B"
    )
    org_b = await app.state.organization_service.create_organization(
        owner_user_id=user_b.id,
        name="Org Beta",
        slug=f"org-beta-{uuid.uuid4().hex[:6]}",
    )
    org_b_id = str(org_b.id)

    # Create an API key and an invitation inside Org A
    assert (
        await client.post(
            f"/api/v1/orgs/{org_a_id}/api-keys",
            json={"name": "CI Key", "scopes": ["org:read"], "expires_in_days": 30},
        )
    ).status_code == 201

    assert (
        await client.post(
            f"/api/v1/orgs/{org_a_id}/invitations",
            json={"email": "invitee@example.com", "role": "viewer"},
        )
    ).status_code == 201

    # Verify raw SQL behavior as vultrix_app
    with psycopg.connect(pg_cluster["app_sync_url"], autocommit=True) as conn:
        rolbypass = conn.execute(
            "SELECT rolbypassrls FROM pg_roles WHERE rolname = 'vultrix_app'"
        ).fetchone()
        assert rolbypass is not None and rolbypass[0] is False

        # Without app.current_org_id set, all tenant tables return 0 rows
        for tbl in (
            "organizations",
            "organization_memberships",
            "organization_invitations",
            "api_keys",
            "audit_logs",
        ):
            cnt = conn.execute(f"SELECT count(*) FROM {tbl}").fetchone()
            assert cnt is not None and cnt[0] == 0, f"Leak in {tbl} when org context unset"

        # Bound to Org B, cannot read or mutate Org A rows
        with conn.transaction():
            conn.execute("SELECT set_config('app.current_org_id', %s, true)", (org_b_id,))
            conn.execute("SELECT set_config('app.current_user_id', %s, true)", (str(user_b.id),))

            seen_keys = conn.execute(
                "SELECT count(*) FROM api_keys WHERE org_id = %s", (org_a_id,)
            ).fetchone()
            assert seen_keys is not None and seen_keys[0] == 0

            seen_invites = conn.execute(
                "SELECT count(*) FROM organization_invitations WHERE org_id = %s", (org_a_id,)
            ).fetchone()
            assert seen_invites is not None and seen_invites[0] == 0

            seen_audits = conn.execute(
                "SELECT count(*) FROM audit_logs WHERE org_id = %s", (org_a_id,)
            ).fetchone()
            assert seen_audits is not None and seen_audits[0] == 0

            upd = conn.execute("UPDATE organizations SET name = 'Pwned' WHERE id = %s", (org_a_id,))
            assert upd.rowcount == 0

        # Inserting a row claiming Org A while bound to Org B violates RLS WITH CHECK
        with pytest.raises(psycopg.errors.InsufficientPrivilege), conn.transaction():
            conn.execute("SELECT set_config('app.current_org_id', %s, true)", (org_b_id,))
            conn.execute(
                """
                INSERT INTO api_keys (
                    id, org_id, created_by_user_id, name,
                    key_prefix, key_hash, scopes_json, expires_at, created_at
                ) VALUES (
                    gen_random_uuid(), %s, %s, 'x',
                    'abcd1234', repeat('a', 64), '["org:read"]'::jsonb,
                    now() + interval '1 day', now()
                )
                """,
                (org_a_id, str(user_b.id)),
            )


async def test_api_cross_tenant_reads_and_writes_blocked(app_ctx: dict[str, Any]) -> None:
    """Default operator cannot access unowned Org B; Org A API key cannot access Org B."""
    client = app_ctx["client"]
    app = app_ctx["app"]

    org_a = (
        await client.post(
            "/api/v1/orgs",
            json={"name": "Tenant A", "slug": f"tenant-a-{uuid.uuid4().hex[:6]}"},
        )
    ).json()

    user_b = await app.state.identity_service.create_user(
        email=f"tenantb-{uuid.uuid4().hex[:6]}@example.com", full_name="Tenant B Owner"
    )
    org_b = await app.state.organization_service.create_organization(
        owner_user_id=user_b.id,
        name="Tenant B",
        slug=f"tenant-b-{uuid.uuid4().hex[:6]}",
    )

    key_a = (
        await client.post(
            f"/api/v1/orgs/{org_a['id']}/api-keys",
            json={"name": "Key A", "scopes": ["org:read"], "expires_in_days": 10},
        )
    ).json()["plaintext_key"]

    # Operator (not member of Org B) cannot read/mutate Org B
    for method, path, payload in [
        ("GET", f"/api/v1/orgs/{org_b.id}", None),
        ("PATCH", f"/api/v1/orgs/{org_b.id}", {"name": "Hacked"}),
        ("DELETE", f"/api/v1/orgs/{org_b.id}", None),
        ("GET", f"/api/v1/orgs/{org_b.id}/members", None),
        ("GET", f"/api/v1/orgs/{org_b.id}/api-keys", None),
        ("GET", f"/api/v1/orgs/{org_b.id}/audit-logs", None),
        ("POST", f"/api/v1/orgs/{org_b.id}/kill-switch", {"paused": True}),
    ]:
        resp = await client.request(method, path, json=payload)
        assert resp.status_code == 403, f"Expected 403 for {method} {path}, got {resp.status_code}"

    # Org A API key works on Org A, rejected on Org B
    assert (
        await client.get(f"/api/v1/orgs/{org_a['id']}", headers={"X-API-Key": key_a})
    ).status_code == 200
    assert (
        await client.get(f"/api/v1/orgs/{org_b.id}", headers={"X-API-Key": key_a})
    ).status_code == 401
