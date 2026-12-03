# Repository Layout & Module Boundaries

VULTRIX uses a single repository containing the Python backend (modular monolith + worker entrypoints + scanner adapters), React/TypeScript frontend, container/Helm deployment packaging, pinned scanner sandbox images, tests, and documentation.

## Directory Tree

```text
vultrix/
├── .github/
│   └── workflows/
│       ├── ci-backend.yml           # ruff, mypy, pytest (unit, parser, tenant-rls), Semgrep, pip-audit
│       ├── ci-frontend.yml          # eslint, tsc, vitest, Playwright e2e, a11y checks
│       └── ci-security.yml          # Trivy image scan, SBOM (Syft/CycloneDX), secret scan (gitleaks)
├── docs/
│   ├── README.md                    # Docs index, assumptions, open questions
│   ├── roadmap.md                   # Phased execution plan (Phases 0-7)
│   ├── architecture/                # C4 diagrams, ERD, repo layout, scoring math
│   ├── adr/                         # MADR-formatted Architecture Decision Records
│   ├── security/                    # RBAC matrix, STRIDE threat models, ASVS checklist
│   ├── api/                         # API outline & OpenAPI specs
│   ├── guides/                      # (Phase 5-7) admin-guide.md, user-guide.md, runbook.md
│   └── CONTRIBUTING.md              # (Phase 1) Local setup, testing, PR checklist
├── backend/
│   ├── pyproject.toml               # Python 3.12, ruff, mypy, pytest, dependencies
│   ├── alembic.ini
│   ├── alembic/
│   │   ├── env.py                   # Uses vultrix_migrator role; reversible migrations
│   │   └── versions/
│   ├── src/
│   │   └── vultrix/
│   │       ├── __init__.py
│   │       ├── main.py              # FastAPI app factory, middleware, routers, lifespan
│   │       ├── cli.py               # Admin CLI (migrations, airgap intel import, bootstrap)
│   │       ├── core/                # Shared kernel (NO domain business logic)
│   │       │   ├── config.py        # Pydantic Settings (saas vs self_hosted, secrets, quotas)
│   │       │   ├── db.py            # Async engine, session factory, SET LOCAL RLS context
│   │       │   ├── redis.py         # Namespaced Redis pool & distributed locks
│   │       │   ├── storage.py       # S3/MinIO client with org-prefixed key enforcement
│   │       │   ├── crypto.py        # KMS-compatible envelope encryption (KEK/DEK)
│   │       │   ├── audit.py         # Append-only audit writer interface & middleware hook
│   │       │   ├── errors.py        # RFC 9457 Problem Details exception hierarchy
│   │       │   ├── events.py        # Typed internal domain event bus (in-process / outbox)
│   │       │   ├── telemetry.py     # OpenTelemetry tracing, Prometheus metrics, JSON logs
│   │       │   └── pagination.py    # Cursor/keyset pagination utilities
│   │       ├── modules/             # Strictly isolated domain modules
│   │       │   ├── identity/        # Users, Argon2id, JWT/refresh sessions, TOTP MFA, API keys
│   │       │   ├── organizations/   # Orgs, memberships, invitations, RBAC policy, retention/export
│   │       │   ├── assets/          # Root domain verification, normalization, lifecycle, diffs
│   │       │   ├── scanning/        # Scope guard, IP pinning, quotas, profiles, runs, sandbox, adapters
│   │       │   │   ├── adapters/    # BaseAdapter + subfinder, amass, httpx, nmap, katana, nuclei, misconfig
│   │       │   │   └── sandbox/     # Docker/K8s ephemeral runner, egress policy, DNS rebind guard
│   │       │   ├── findings/        # Fingerprinting, dedup, status workflow, comments, saved views
│   │       │   ├── intelligence/    # NVD/KEV/EPSS/OSV/CWE mirror, CPE->CVE, explainable risk scorer
│   │       │   ├── reporting/       # PDF/HTML/CSV/JSON generators, analytics/MTTR, white-label
│   │       │   ├── ai/              # Provider abstraction, redactor, prompt templates, async enrichment
│   │       │   └── notifications/   # Alert rules, email/webhook/Slack/Teams dispatch, delivery log
│   │       └── workers/             # Worker & scheduler entrypoints
│   │           ├── broker.py        # Dramatiq Redis broker + middleware (RLS context, metrics)
│   │           ├── scheduler.py     # Postgres advisory-locked cron dispatcher (scans & CVE sync)
│   │           ├── discovery.py     # Pool: subfinder, amass, httpx, katana, asset verification
│   │           ├── detection.py     # Pool: nmap, nuclei, misconfig checks
│   │           ├── enrichment.py    # Pool: parsing, normalization, dedup, CPE->CVE, risk scoring
│   │           ├── intel_sync.py    # Pool: NVD/KEV/EPSS/OSV/CWE ingestion
│   │           ├── ai_worker.py     # Pool: redacted AI enrichment (isolated failure domain)
│   │           └── delivery.py      # Pool: report rendering & webhook/email notifications
│   └── tests/
│       ├── conftest.py
│       ├── unit/                    # Pure domain logic (target 80%+ coverage)
│       ├── parsers/                 # Recorded fixture tests for every scanner adapter
│       │   └── fixtures/            # Sanitized subfinder, amass, httpx, nmap, katana, nuclei outputs
│       ├── integration/             # Postgres, Redis, MinIO, API + worker round-trips
│       └── security/                # Cross-tenant RLS isolation, RBAC bypass, SSRF/DNS rebind tests
├── frontend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── playwright.config.ts
│   ├── src/
│   │   ├── app/                     # Router, auth/org context providers, theme (dark mode)
│   │   ├── api/                     # OpenAPI-generated TypeScript client & React Query hooks
│   │   ├── components/
│   │   │   ├── ui/                  # Accessible Radix/Tailwind primitives (WCAG 2.1 AA)
│   │   │   └── layout/              # Shell, sidebar, org switcher, empty/loading/error states
│   │   └── features/                # Feature slices aligned with backend modules
│   │       ├── auth/
│   │       ├── onboarding/          # Domain verification-first onboarding wizard
│   │       ├── dashboard/           # Risk posture, trends, MTTR
│   │       ├── assets/              # Inventory filters, lifecycle badges, change history
│   │       ├── scans/               # Wizard showing exact tools + intrusiveness level, live cancel
│   │       ├── findings/            # Bulk actions, saved views, evidence, timeline, AI panel
│   │       ├── reports/             # Report builder, exports, white-label settings
│   │       └── settings/            # Members, RBAC, API keys, AI opt-in, risk weights, alerts
│   └── tests/
│       ├── unit/
│       └── e2e/                     # Playwright critical user flow & axe-core accessibility specs
├── infra/
│   ├── docker/
│   │   ├── docker-compose.yml       # Local dev & single-node self-hosted compose stack
│   │   ├── docker-compose.prod.yml  # Hardened self-hosted overrides (TLS, non-root socket proxy)
│   │   ├── api.Dockerfile
│   │   ├── worker.Dockerfile
│   │   └── frontend.Dockerfile
│   ├── scanner-images/              # Pinned, minimal non-root images per scanner tool
│   │   ├── subfinder.Dockerfile
│   │   ├── amass.Dockerfile
│   │   ├── httpx.Dockerfile
│   │   ├── nmap.Dockerfile
│   │   ├── katana.Dockerfile
│   │   └── nuclei.Dockerfile
│   ├── egress-proxy/                # Validating DNS + L3/L4 egress filter configuration
│   └── helm/
│       └── vultrix/                 # Kubernetes chart (API, worker pools, K8s job RBAC, NetPols)
├── docker-compose.yml               # Root convenience wrapper / symlink to infra/docker/
├── .env.example                     # Fully documented environment variables (no real secrets)
└── README.md
```

## Internal Module Structure Convention

Each directory under `backend/src/vultrix/modules/<module>/` follows a consistent internal layout:

```text
modules/<module>/
├── __init__.py          # Public facade exports ONLY (DTOs, service protocol, FastAPI router)
├── router.py            # FastAPI endpoints (thin HTTP adapter; delegates to service)
├── schemas.py           # Pydantic v2 request/response DTOs
├── models.py            # SQLAlchemy 2 ORM models (tenant-owned tables include org_id)
├── repository.py        # Data access enforcing org_id filter + RLS context assertion
├── service.py           # Domain logic & transaction boundaries; emits audit + domain events
└── tasks.py             # (Optional) Dramatiq actor definitions invoking module services
```

## Strict Module Boundary Rules

To keep the modular monolith extractable into independent services without spaghetti coupling:

1. **No cross-module ORM/table imports:** Module A MUST NOT import `models.py` or `repository.py` from Module B. Cross-module foreign keys exist in PostgreSQL migrations for referential integrity, while application calls go strictly through the target module's public `__init__.py` service interface and Pydantic DTOs.
2. **Dependency direction (DAG):**
   - `core` depends on nothing in `modules`.
   - `identity` and `organizations` form the tenant/auth foundation.
   - `assets` depends on `organizations` (verified scope & org settings) and `core`.
   - `intelligence` depends only on `core` (stateless scoring + global CVE mirror).
   - `scanning` depends on `organizations` (quotas/kill-switch) and `assets` (verified scope & asset resolution) via service contracts.
   - `findings` depends on `assets`, `scanning`, and `intelligence` via service contracts.
   - `reporting`, `ai`, and `notifications` are downstream consumers reading via module query services or reacting to domain events.
3. **Enforcement in CI:** Starting in Phase 1, `import-linter` (configured in `pyproject.toml`) enforces forbidden cross-module private imports on every commit.
4. **Core-to-Module isolation:** `core/` never imports from `modules/`.
