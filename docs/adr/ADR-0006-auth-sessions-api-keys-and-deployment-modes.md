# ADR-0006: Direct Workspace Access, Scoped API Keys & Deployment Modes

## Status
Accepted (Updated: Login System Removed)

## Context
Per explicit operator requirement (`REMOVE LOGIN SYSTEM`), interactive browser/API requests operate directly as the seeded `Workspace Operator` (`operator@vultrix.local`) without password login, email verification, password reset, TOTP MFA, or JWT/refresh session flows, while programmatic clients continue authenticating with org-scoped `X-API-Key` credentials.

## Decision Drivers
- Zero-friction direct workspace startup on local and private deployments.
- Retain strict multi-tenant PostgreSQL RLS isolation, immutable audit logging, and scoped API key boundaries for automated pipelines.
- Maintain `DEPLOYMENT_MODE=saas` vs `self_hosted` gating.

## Decision
Remove interactive login/password/session/MFA routes and UI screens (`0002_remove_login_system`), auto-seed a default workspace operator and `Default Workspace`, and continue enforcing **org-scoped API keys** (`vlt_live_<prefix>_<secret>`, SHA-256 hashed, permission-bounded) and **PostgreSQL `FORCE ROW LEVEL SECURITY`**.

**Security Note:** Because interactive login is disabled, network access to VULTRIX beyond localhost must be protected by a reverse-proxy authentication gateway (SSO/OIDC/mTLS) or private network/VPN controls.
