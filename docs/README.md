# VULTRIX Documentation Index — Phase 0

This directory contains the Phase 0 architecture and planning deliverables for **VULTRIX**.

## Phase 0 Assumptions & Defaults

To proceed without blocking while keeping every decision explicit and reversible:

1. **Dual-Mode Single Codebase:** A single codebase deploys as **Cloud SaaS** (`DEPLOYMENT_MODE=saas`) or **Self-Hosted Enterprise** (`DEPLOYMENT_MODE=self_hosted`), gated by configuration and feature policies.
   - *Default:* `Super Administrator` exists only in `saas` mode outside org scope; in `self_hosted` mode, instance-level controls (e.g., enabling internal RFC1918 scanning, offline CVE bundle import) use explicit admin CLI / instance configuration rather than a cross-tenant SaaS operator account.
2. **PostgreSQL & Python Baseline:** PostgreSQL 16 (strict `FORCE ROW LEVEL SECURITY`) and Python 3.12 (FastAPI + Pydantic v2 + SQLAlchemy 2 async + Alembic) are the runtime targets.
   - *Note:* The current host environment has `python3` 3.14, `uv`, `docker`, `docker compose` (2.40.3), and Node 24 installed; Phase 1 will pin Python 3.12 via `uv` and Docker images for deterministic builds.
3. **API Tenancy Scoping:** Tenant-owned REST endpoints use explicit path-scoped tenancy (`/api/v1/orgs/{org_id}/...`) rather than implicit header-only tenancy, paired with scoped API keys bound to a single `org_id`.
4. **Scanner Execution Backend:** Local development and self-hosted Docker Compose use the Docker Engine API (via a tightly scoped socket proxy or runner daemon) to launch ephemeral sandboxed containers; Kubernetes deployments use native Kubernetes `Job` specs with `NetworkPolicy` and `SecurityContext`.
5. **UI Component Library:** React + TypeScript + Vite + Tailwind CSS v4 paired with **Radix UI primitives** (via shadcn-style owned components) for WCAG 2.1 AA compliance and first-class dark mode.
6. **Air-Gapped & Offline Support:** CVE intelligence (NVD, CISA KEV, EPSS, OSV, CWE) syncs into local PostgreSQL tables via scheduled jobs or signed offline bundle import; AI enrichment defaults to disabled until an org explicitly opts in and configures an allowed provider (including local Ollama).

## Open Questions for Architecture Review (Max 5)

We have proceeded with sensible defaults documented in the ADRs. Please confirm or override before Phase 1 starts:

1. **Task Queue (`ADR-0003`):** We recommend **Dramatiq + Redis + a Postgres-locked scheduler** over Celery for simpler `acks_late` reliability and cleaner async/subprocess worker boundaries. Confirm Dramatiq, or prefer Celery?
2. **Super Administrator Data Access (`ADR-0002`, RBAC Matrix):** By default, `Super Administrator` (SaaS only) can manage org lifecycle, quotas, global kill switch, and platform telemetry, **cannot** read tenant assets/findings/raw artifacts directly due to strict Postgres RLS. Do you want a break-glass impersonation workflow with dual-control/audit, or keep strict zero-access?
3. **Intrusive Scan Scope (`M2/M3`, RBAC Matrix):** By default, `intrusive` scan profiles (e.g., active Amass brute-force, higher-rate Nuclei templates beyond safe passive/version checks, deeper Katana crawl) require `Organization Owner` or `Security Administrator` role, explicit `intrusive_opt_in=true`, and written justification per run. Should `Security Analyst` ever be permitted to trigger intrusive scans?
4. **API Key & Token Lifetimes (`ADR-0006`):** Default lifetimes are `15 min` JWT access tokens, `7 day` rotating refresh tokens, and configurable API keys (`max 365 days`, default `90 days`). Any compliance-driven shorter caps?
5. **Initial Scanner Version & Template Governance (`ADR-0005`):** Default policy pins exact image digests for `subfinder`, `amass`, `httpx`, `nmap`, `katana`, and `nuclei` plus a curated safe Nuclei template tag set (`exposure,misconfig,cve,tech,ssl,dns` excluding `dos,fuzz,intrusive,bruteforce`). Confirm this baseline for Phase 2–3?

## Deliverable Map

| Deliverable | Document |
|---|---|
| C4 System Context | [c4-context.md](architecture/c4-context.md) |
| C4 Container Diagram | [c4-container.md](architecture/c4-container.md) |
| Data Model & ERD | [data-model.md](architecture/data-model.md) |
| Pipeline & Risk Scoring | [risk-scoring-and-pipeline.md](architecture/risk-scoring-and-pipeline.md) |
| Repository Layout | [repo-layout.md](architecture/repo-layout.md) |
| Architecture Decision Records | [adr/README.md](adr/README.md) |
| RBAC Permission Matrix | [security/rbac-matrix.md](security/rbac-matrix.md) |
| STRIDE Threat Model | [security/stride-threat-model.md](security/stride-threat-model.md) |
| REST API Outline | [api/api-outline.md](api/api-outline.md) |
| OpenAPI 3.1 Outline | [api/openapi-outline.yaml](api/openapi-outline.yaml) |
| Phased Roadmap | [roadmap.md](roadmap.md) |
