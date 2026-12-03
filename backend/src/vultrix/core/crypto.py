"""KMS-compatible AES-256-GCM envelope encryption and cryptographic token helpers."""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import secrets
from dataclasses import dataclass
from typing import Protocol

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF


class KeyManagementBackend(Protocol):
    """Protocol for KEK providers (Env master key, HashiCorp Vault Transit, AWS/GCP KMS)."""

    @property
    def key_version(self) -> str: ...

    def wrap_dek(self, dek: bytes, *, context: bytes) -> bytes: ...

    def unwrap_dek(self, wrapped_dek: bytes, *, context: bytes) -> bytes: ...


class EnvMasterKeyBackend:
    """Local/self-hosted KEK backend deriving wrapping keys via HKDF-SHA256."""

    def __init__(self, master_key_b64: str, *, key_version: str = "v1") -> None:
        raw_master = base64.b64decode(master_key_b64.encode("ascii"), validate=True)
        if len(raw_master) != 32:
            raise ValueError("Master key must be exactly 32 bytes")
        self._master_key = raw_master
        self._key_version = key_version

    @property
    def key_version(self) -> str:
        return self._key_version

    def _derive_kek(self, context: bytes) -> bytes:
        hkdf = HKDF(
            algorithm=hashes.SHA256(),
            length=32,
            salt=self._key_version.encode("utf-8"),
            info=b"vultrix-kek:" + context,
        )
        return hkdf.derive(self._master_key)

    def wrap_dek(self, dek: bytes, *, context: bytes) -> bytes:
        nonce = os.urandom(12)
        kek = self._derive_kek(context)
        ct = AESGCM(kek).encrypt(nonce, dek, context)
        return nonce + ct

    def unwrap_dek(self, wrapped_dek: bytes, *, context: bytes) -> bytes:
        if len(wrapped_dek) < 29:
            raise ValueError("Malformed wrapped DEK")
        nonce, ct = wrapped_dek[:12], wrapped_dek[12:]
        kek = self._derive_kek(context)
        return AESGCM(kek).decrypt(nonce, ct, context)


@dataclass(frozen=True, slots=True)
class EncryptedBlob:
    """Self-contained envelope-encrypted blob."""

    ciphertext: bytes
    wrapped_dek: bytes
    key_version: str


class EnvelopeCipher:
    """AES-256-GCM envelope cipher binding ciphertext to tenant/record AAD."""

    def __init__(self, kms: KeyManagementBackend) -> None:
        self._kms = kms

    def encrypt(self, plaintext: bytes, *, aad: str) -> EncryptedBlob:
        """Encrypt plaintext under a fresh per-record 256-bit DEK."""
        aad_bytes = aad.encode("utf-8")
        dek = os.urandom(32)
        nonce = os.urandom(12)
        ciphertext = nonce + AESGCM(dek).encrypt(nonce, plaintext, aad_bytes)
        wrapped_dek = self._kms.wrap_dek(dek, context=aad_bytes)
        return EncryptedBlob(
            ciphertext=ciphertext,
            wrapped_dek=wrapped_dek,
            key_version=self._kms.key_version,
        )

    def decrypt(self, blob: EncryptedBlob, *, aad: str) -> bytes:
        """Unwrap DEK and decrypt payload, verifying AAD integrity."""
        if len(blob.ciphertext) < 29:
            raise ValueError("Malformed ciphertext blob")
        aad_bytes = aad.encode("utf-8")
        dek = self._kms.unwrap_dek(blob.wrapped_dek, context=aad_bytes)
        nonce, ct = blob.ciphertext[:12], blob.ciphertext[12:]
        return AESGCM(dek).decrypt(nonce, ct, aad_bytes)


def sha256_hex(value: str) -> str:
    """Compute SHA-256 hex digest for hashed tokens and API keys."""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def constant_time_equals(a: str, b: str) -> bool:
    """Constant-time string comparison."""
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def generate_opaque_token(nbytes: int = 32) -> str:
    """Generate a URL-safe CSPRNG token."""
    return secrets.token_urlsafe(nbytes)


def generate_api_key() -> tuple[str, str, str]:
    """Return `(plaintext_key, key_prefix, sha256_hash)` for scoped API keys."""
    prefix = secrets.token_hex(4)
    secret_part = secrets.token_urlsafe(24)
    full_key = f"vlt_live_{prefix}_{secret_part}"
    return full_key, prefix, sha256_hex(full_key)
