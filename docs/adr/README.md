# Architecture Decision Records (ADRs)

All major technical decisions, stack deviations/selections, and security trade-offs for VULTRIX are recorded here using MADR format.

| ID | Title | Status | Summary |
|---|---|---|---|
| [ADR-0001](ADR-0001-modular-monolith-and-worker-pools.md) | Modular Monolith API with Separate Worker Pools | Accepted | 9 strict-boundary domain modules in one API binary + isolated Dramatiq worker pools |
| [ADR-0002](ADR-0002-postgresql-rls-multi-tenancy.md) | PostgreSQL Row-Level Security & Repository Tenancy | Accepted | `org_id` + `FORCE ROW LEVEL SECURITY` + `SET LOCAL` + `NOBYPASSRLS` app role |
| [ADR-0003](ADR-0003-dramatiq-job-queue-and-db-scheduler.md) | Dramatiq Broker & Postgres-Locked Scheduler | Accepted | Dramatiq over Celery for deterministic `acks_late` and clean worker isolation |
| [ADR-0004](ADR-0004-sandboxed-scanner-execution-and-ssrf-defense.md) | Sandboxed Scanner Execution & DNS Rebinding Defense | Accepted | Ephemeral non-root read-only containers + IP pinning + L3/L4 egress filtering |
| [ADR-0005](ADR-0005-scanner-adapter-contract-and-normalization.md) | Scanner Adapter Contract, Normalization & Fingerprinting | Accepted | Unified 5-stage adapter contract + tool-independent normalization + stable SHA-256 fingerprints |
| [ADR-0006](ADR-0006-auth-sessions-api-keys-and-deployment-modes.md) | Auth, Rotating Refresh Sessions, API Keys & Deployment Modes | Accepted | Argon2id, 15m JWT, rotating refresh tokens, TOTP MFA, org-scoped API keys, dual deployment |
| [ADR-0007](ADR-0007-cve-local-mirror-and-explainable-risk-scoring.md) | Local CVE Intelligence Mirror & Explainable Risk Scoring | Accepted | Offline-capable NVD/KEV/EPSS/OSV/CWE Postgres mirror + transparent 0–100 scoring |
| [ADR-0008](ADR-0008-ai-provider-abstraction-and-redaction.md) | AI Provider Abstraction, Redaction & Async Enrichment | Accepted | Async-only enrichment via Anthropic/OpenAI/Ollama with pre-flight PII/target redaction |
| [ADR-0009](ADR-0009-frontend-stack-and-a11y-design-system.md) | Frontend Stack & Accessible Design System | Accepted | React + TypeScript + Vite + Tailwind + Radix UI targeting WCAG 2.1 AA and dark mode |
| [ADR-0010](ADR-0010-envelope-encryption-and-secrets-management.md) | Envelope Encryption & Secrets Management | Accepted | KMS-compatible KEK/DEK envelope encryption for credentials, TOTP, and webhooks |
