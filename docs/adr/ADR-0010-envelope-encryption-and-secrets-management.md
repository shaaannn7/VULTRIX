# ADR-0010: Envelope Encryption & Secrets Management

## Status
Accepted

## Context
VULTRIX stores sensitive operational secrets at rest: user TOTP MFA seeds, notification channel credentials (SMTP passwords, Slack/Teams/Webhook HMAC secrets), external AI provider API keys configured per org, and (in later phases) read-only cloud provider credentials.

## Decision Drivers
- Support KMS-backed key rotation in Cloud SaaS (AWS/GCP KMS or HashiCorp Vault) and self-contained key management in self-hosted Compose installs.
- Ensure database dumps alone cannot expose TOTP seeds, webhook secrets, or third-party tokens.
- Guarantee secrets are never logged in structured logs, error traces, or audit entries.

## Considered Options
1. **Single Static Application Encryption Key (`Fernet` env var):**
   - *Pros:* Simple setup.
   - *Cons:* Hard key rotation (must decrypt/re-encrypt every row at once), no KMS hardware boundary in Cloud SaaS.
2. **KMS-Compatible Envelope Encryption (`KEK` + per-record `DEK` using AES-256-GCM) (Recommended):**
   - *Pros:* Standard cryptographic isolation, easy KEK rotation, works identically with cloud KMS or local Vault/master KEK.

## Decision
Implement **AES-256-GCM envelope encryption** (`core/crypto.py`) behind a `KeyManagementBackend` protocol supporting:
1. `EnvMasterKeyBackend` (HKDF-derived KEK from secret env/file for local dev & basic self-hosted Compose).
2. `TransitKmsBackend` (HashiCorp Vault Transit / AWS KMS / GCP KMS for Cloud SaaS and hardened enterprise).

**Recommendation rationale:** Envelope encryption with a pluggable KEK provider provides KMS-grade key isolation in SaaS while remaining zero-dependency for Docker Compose self-hosting.

## Implementation Notes
- Each encrypted record stores `(ciphertext, nonce, encrypted_dek, key_version, aad)` where `aad` binds `(org_id, table_name, record_id, column_name)` so ciphertext cannot be transplanted across tenants or rows.
- Sensitive fields use explicit Pydantic `SecretStr` wrappers and custom `__repr__` / log-redaction filters so raw secrets cannot appear in JSON logs or OpenTelemetry spans.
