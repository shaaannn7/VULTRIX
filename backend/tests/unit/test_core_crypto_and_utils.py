"""Unit tests for core envelope encryption, configuration, storage, pagination, and events."""

from __future__ import annotations

import uuid

import pytest
from cryptography.exceptions import InvalidTag

from vultrix.core.config import Settings
from vultrix.core.crypto import (
    EnvelopeCipher,
    EnvMasterKeyBackend,
    constant_time_equals,
    generate_api_key,
    sha256_hex,
)
from vultrix.core.events import DomainEvent, EventBus
from vultrix.core.pagination import decode_cursor, encode_cursor
from vultrix.core.redis import global_key, tenant_key
from vultrix.core.storage import org_artifact_key
from vultrix.core.telemetry import _scrub_secrets

pytestmark = pytest.mark.unit


def test_envelope_encryption_roundtrip_and_aad_binding() -> None:
    kms = EnvMasterKeyBackend("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", key_version="v1")
    cipher = EnvelopeCipher(kms)
    blob = cipher.encrypt(b"webhook-secret-token", aad="org:123:webhook")

    assert blob.key_version == "v1"
    assert cipher.decrypt(blob, aad="org:123:webhook") == b"webhook-secret-token"

    # Transplanting ciphertext to another tenant/record AAD must fail
    with pytest.raises(InvalidTag):
        cipher.decrypt(blob, aad="org:999:webhook")


def test_env_master_key_validation() -> None:
    with pytest.raises(ValueError):
        EnvMasterKeyBackend("c2hvcnQ=", key_version="v1")


def test_settings_validation_rejects_bad_kms() -> None:
    with pytest.raises(ValueError):
        Settings(kms_master_key_b64="c2hvcnQ=")


def test_crypto_tokens_and_api_key_format() -> None:
    key, prefix, hashed = generate_api_key()
    assert key.startswith(f"vlt_live_{prefix}_")
    assert sha256_hex(key) == hashed
    assert constant_time_equals("abc", "abc")
    assert not constant_time_equals("abc", "abd")


def test_org_artifact_key_prevents_traversal() -> None:
    oid = uuid.uuid4()
    key = org_artifact_key(oid, "scans", "run-1", "raw.json")
    assert key == f"orgs/{oid}/scans/run-1/raw.json"

    for unsafe in ("..", "../secret", "scans/../../etc/passwd", ""):
        with pytest.raises(ValueError):
            org_artifact_key(oid, unsafe)


def test_redis_key_namespacing() -> None:
    oid = uuid.uuid4()
    assert tenant_key(oid, "rate:limit", "k1") == f"vultrix:org:{oid}:rate_limit:k1"
    assert global_key("kill:switch", "paused") == "vultrix:global:kill_switch:paused"


def test_cursor_roundtrip_and_invalid_cursor() -> None:
    c = encode_cursor({"id": "abc", "n": 42})
    assert decode_cursor(c) == {"id": "abc", "n": 42}
    with pytest.raises(ValueError):
        decode_cursor("not-valid-base64!!!")


def test_log_secret_scrubbing() -> None:
    cleaned = _scrub_secrets(
        None,
        "info",
        {
            "event": "test",
            "password": "my-secret-password",
            "Authorization": "Bearer xyz",
            "user_id": "u1",
        },
    )
    assert cleaned["password"] == "[REDACTED]"
    assert cleaned["Authorization"] == "[REDACTED]"
    assert cleaned["user_id"] == "u1"


async def test_event_bus_dispatch() -> None:
    bus = EventBus()
    seen: list[str] = []

    async def handler(ev: DomainEvent) -> None:
        seen.append(ev.event_name)

    bus.subscribe("org.created", handler)
    await bus.publish(DomainEvent(event_name="org.created"))
    assert seen == ["org.created"]
