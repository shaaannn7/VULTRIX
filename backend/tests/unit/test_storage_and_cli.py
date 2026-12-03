"""Unit and integration tests for S3 storage wrapper, CLI, user creation, and org keys."""

from __future__ import annotations

import uuid
from io import BytesIO
from typing import Any
from unittest.mock import MagicMock, patch

import pytest
from botocore.exceptions import ClientError

from vultrix.cli import main as cli_main
from vultrix.core.storage import S3ObjectStorage

pytestmark = pytest.mark.unit


async def test_s3_object_storage_operations_with_mock_client() -> None:
    fake_boto = MagicMock()
    fake_boto.head_bucket.return_value = {}
    fake_boto.get_object.return_value = {"Body": BytesIO(b"raw-scan-output")}
    paginator = MagicMock()
    paginator.paginate.return_value = [{"Contents": [{"Key": "orgs/1/a.txt"}]}]
    fake_boto.get_paginator.return_value = paginator

    with patch("vultrix.core.storage.boto3.client", return_value=fake_boto):
        store = S3ObjectStorage(
            endpoint_url="http://127.0.0.1:9000",
            access_key="k",
            secret_key="s",
            bucket="bkt",
        )
        assert await store.health_check() is True
        await store.put_bytes("orgs/1/a.txt", b"raw-scan-output", content_type="text/plain")
        assert await store.get_bytes("orgs/1/a.txt") == b"raw-scan-output"
        assert await store.delete_prefix("orgs/1/") == 1

        fake_boto.head_bucket.side_effect = ClientError(
            {"Error": {"Code": "404", "Message": "Not Found"}}, "HeadBucket"
        )
        assert await store.health_check() is False


def test_cli_invokes_bootstrap_without_password() -> None:
    with patch("vultrix.cli._bootstrap_super_admin") as mock_boot:
        rc = cli_main(["bootstrap-super-admin", "--email", "op@example.com"])
        assert rc == 0
        mock_boot.assert_called_once()


@pytest.mark.integration
async def test_profile_update_user_creation_and_kill_switch(app_ctx: dict[str, Any]) -> None:
    client = app_ctx["client"]

    # Operator profile read & update
    me = await client.get("/api/v1/users/me")
    assert me.status_code == 200
    upd = await client.patch("/api/v1/users/me", json={"full_name": "Updated Operator"})
    assert upd.status_code == 200 and upd.json()["full_name"] == "Updated Operator"

    # Create additional directory user
    u_email = f"dir-{uuid.uuid4().hex[:6]}@example.com"
    created_u = await client.post(
        "/api/v1/users", json={"email": u_email, "full_name": "Directory User"}
    )
    assert created_u.status_code == 201
    assert (
        await client.post("/api/v1/users", json={"email": u_email, "full_name": "Dup"})
    ).status_code == 409

    # Create org, list keys, toggle kill switch
    org = (
        await client.post(
            "/api/v1/orgs",
            json={"name": "Full Flow Org", "slug": f"full-flow-{uuid.uuid4().hex[:6]}"},
        )
    ).json()
    org_id = org["id"]

    await client.post(
        f"/api/v1/orgs/{org_id}/api-keys",
        json={"name": "Owner Key", "scopes": ["org:read"], "expires_in_days": 30},
    )
    keys = (await client.get(f"/api/v1/orgs/{org_id}/api-keys")).json()
    assert len(keys) == 1

    ks = await client.post(f"/api/v1/orgs/{org_id}/kill-switch", json={"paused": True})
    assert ks.status_code == 200 and ks.json()["kill_switch_paused"] is True
