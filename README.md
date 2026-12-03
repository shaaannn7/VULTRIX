# VULTRIX

**Enterprise Attack Surface Discovery & Security Posture Console**

![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-0f172a?style=flat-square&logo=python&logoColor=10e8a5)
![FastAPI](https://img.shields.io/badge/API-FastAPI-0f172a?style=flat-square&logo=fastapi&logoColor=10e8a5)
![React 18 + Tailwind v4](https://img.shields.io/badge/UI-React_18_%2B_Tailwind_v4-0f172a?style=flat-square&logo=react&logoColor=10e8a5)
![PostgreSQL 16 RLS](https://img.shields.io/badge/Tenancy-Postgres_FORCE_RLS-0f172a?style=flat-square&logo=postgresql&logoColor=10e8a5)
![WCAG 2.1 AA](https://img.shields.io/badge/Accessibility-WCAG_2.1_AA-065f46?style=flat-square)

VULTRIX is an authorized-only, multi-tenant vulnerability discovery and security posture platform designed for security engineering teams, pentest groups, and MSSPs. It combines hard tenant isolation at the PostgreSQL layer, deterministic (AI-independent) 5-factor risk scoring, scoped CI credentials, immutable audit logging, and an instant emergency kill-switch interlock.

---

## Key Capabilities

### Implemented Live Platform (Phase 1 Foundation)
- **Direct Workspace Access (No-Login Mode):** Opens directly into an operator workspace backed by real PostgreSQL multi-tenant records (`GET/PATCH /api/v1/users/me`, `GET/POST /api/v1/orgs`).
- **PostgreSQL Dual-Role RLS Multi-Tenancy:** Every tenant-owned table requires `org_id` with `FORCE ROW LEVEL SECURITY` (`vultrix_migrator` owns schema; runtime `vultrix_app` connects with `NOBYPASSRLS`).
- **Role-Based Access Control (RBAC):** Server-enforced permission matrix across `org_owner`, `security_admin`, `security_analyst`, `developer`, and `viewer`, with last-owner protection.
- **Scoped API Keys (`X-API-Key`):** HMAC-SHA256 keys locked to one organization, intersecting caller role permissions with explicit API scopes (`org:read`, `domains:read`, `assets:read`, `scans:read`, `scans:run_passive_standard`, `findings:read`, `reports:read_download`), expiration windows, and copy-ready cURL snippets.
- **Audited Emergency Kill Switch:** Instant workspace scan pause/resume (`POST /api/v1/orgs/{org_id}/kill-switch`) gated to `org_owner` and `security_admin`, requiring a mandatory reason (`>=10` characters) and displaying a persistent top-of-page paused alert banner.
- **Append-Only Audit Trail:** Database-enforced immutable audit logs with cursor pagination, search/outcome filtering, JSON inspection, and JSON export.
- **Accessible Dark & Light Console:** Keyboard-navigable (`Ctrl+K` / `Cmd+K` Command Palette), responsive desktop sidebar + mobile drawer layout, verified zero `@axe-core/playwright` WCAG 2.1 AA violations.

### Built-In Interactive Demo Mode (Presentation & Walkthroughs)
- **One-Click Toggle or URL Deep-Link:** Activate via the top-bar **Demo Mode** button, `Ctrl+K` -> **Enable Demo Mode**, or launch directly at `http://localhost:5173/?demo=1` (`?demo=0` returns to Live Mode).
- **Zero Database Pollution:** Demo Mode simulates realistic security data (`Northstar Financial Ops (Demo)`, `3` verified domains, `28` assets, `14` prioritized findings, `CVE-2024-21626` / `CVE-2023-44487` mirror enrichment, and sample reports) strictly inside the browser session without modifying PostgreSQL rows.
- **Explainable Risk Formula Inspector:** Click any finding on Overview or **Findings** to inspect the exact weighted math across `Severity (CVSS) 30%`, `Exploitability 25%`, `Internet Exposure 20%`, `Asset Criticality 15%`, and `Confidence & Age 10%`.
- **4-Step Presenter Walkthrough Guide:** Built-in modal guiding evaluators through Posture Overview -> Assets/Scans/Findings -> Audited Kill Switch -> System Health & Governance.

---

## System Architecture

```mermaid
flowchart LR
    Browser["Browser Operator Console (React + Tailwind v4)"] -->|"HTTP :5173"| Nginx["frontend (nginx:1.27-alpine)"]
    Nginx -->|"/api & /health proxy"| API["api (FastAPI :8000)"]
    API -->|"Async RLS Session (vultrix_app)"| PG["postgres (PostgreSQL 16 FORCE RLS :5432)"]
    API -->|"Broker & Locks"| Redis["redis (Redis 7 :6381->6379)"]
    API -->|"Artifacts"| S3["s3 (RustFS S3-Compatible :9000/:9001)"]
    Scheduler["scheduler (vultrix.workers.scheduler)"] -->|"Enqueue"| Redis
    Worker["worker (Dramatiq Consumer)"] -->|"Jobs"| Redis
    Worker -->|"Tenant Queries"| PG
```

### Docker Compose Stack

| Service | Purpose | Host Port |
|---|---|---|
| `frontend` | React production bundle + Nginx `/api/` & `/health/` proxy | `http://localhost:5173` |
| `api` | FastAPI modular monolith + OpenAPI 3.1 docs | `http://localhost:8000` |
| `postgres` | PostgreSQL 16 with dual-role (`vultrix_migrator` / `vultrix_app`) & RLS | `127.0.0.1:5432` |
| `redis` | Redis 7 broker for Dramatiq workers, locks & rate limits | `127.0.0.1:6381` |
| `s3` | RustFS S3-compatible object storage + admin console | `9000` / `http://localhost:9001` |
| `migrate` | One-shot Alembic schema migration runner (`alembic upgrade head`) | — |
| `s3-init` | One-shot S3 bucket initialization (`vultrix-artifacts`) | — |
| `worker` | Background Dramatiq worker process | — |
| `scheduler` | Periodic job scheduler (`python3 -m vultrix.workers.scheduler`) | — |

---

## Quickstart

### 1. Run Full Stack via Docker Compose

```bash
cp .env.example .env
# Optional: replace dev passwords and KMS_MASTER_KEY_B64 in .env
docker compose up --build -d
```

Open in your browser:
- **Live Console:** `http://localhost:5173`
- **Presentation Demo Mode:** `http://localhost:5173/?demo=1`
- **OpenAPI / Swagger UI:** `http://localhost:8000/api/v1/docs`
- **Health Checks:** `http://localhost:8000/health/live` and `http://localhost:8000/health/ready`
- **S3 Console:** `http://localhost:9001`

### 2. 3-Minute Demo Walkthrough Script

1. **Open Demo Mode:** Click **Demo Mode** in the top bar (or navigate to `http://localhost:5173/?demo=1`). Notice the persistent notice banner confirming all metrics are simulated and live workspace data is untouched.
2. **Walk the Posture Story:** Open **Walkthrough Guide** in the Demo banner or walk straight through **Overview** (`4 / 5` onboarding steps complete, `14` open findings, `3` verified domains, `28` confirmed assets, `74 / 100` risk score).
3. **Explain Deterministic Scoring:** Click **Inspect** on `CVE-2024-21626` in **Top risks** (or visit **Findings**) to show how Severity, Exploitability, Exposure, Asset Criticality, and Confidence/Age sum transparently to 100% without needing external AI.
4. **Demonstrate Operational Safety:** Click **Engage Kill Switch**, attempt to submit without 10 characters (blocked), enter a clear reason, confirm **Pause Scanning**, and show the persistent top-of-page paused alert banner before clicking **Resume scanning**.
5. **Show Live Tenant Governance:** Click **Exit Demo** to return to Live Mode, inspect **Governance & Policy -> System Health** (`PostgreSQL RLS Connected`, `Redis Broker Ready`), create a scoped CI key under **Scoped API Keys**, and review the audit trail under **Audit Log**.

---

## RBAC Matrix & Phase 1 API Endpoints

### Workspace Roles (`rbac.py`)

| Role | Summary Permissions |
|---|---|
| `org_owner` | Full workspace control, policy retention updates, role assignment, kill switch, and org deletion |
| `security_admin` | Kill switch, member management (non-owner), scoped API keys, audit log reads, domains & scans |
| `security_analyst` | Discovery execution, finding triage, remediation verification, reports & asset criticality updates |
| `developer` | View findings/assets/scans, comment, transition remediation state |
| `viewer` | Read-only posture, domains, assets, findings, and reports |

### Core REST Endpoints (`/api/v1`)

- **Operator & Directory:** `GET /users/me`, `PATCH /users/me`, `POST /users`
- **Organizations & Policy:** `GET /orgs`, `POST /orgs`, `GET /orgs/{org_id}`, `PATCH /orgs/{org_id}`, `DELETE /orgs/{org_id}`
- **Kill Switch:** `POST /orgs/{org_id}/kill-switch`
- **Members & Invitations:** `GET /orgs/{org_id}/members`, `PATCH /orgs/{org_id}/members/{target_user_id}`, `DELETE /orgs/{org_id}/members/{target_user_id}`, `POST /orgs/{org_id}/invitations`, `POST /invitations/accept`
- **Scoped API Keys:** `GET /orgs/{org_id}/api-keys`, `POST /orgs/{org_id}/api-keys`, `DELETE /orgs/{org_id}/api-keys/{key_id}`
- **Audit Log:** `GET /orgs/{org_id}/audit-logs`

To bootstrap a SaaS Super Administrator (when `DEPLOYMENT_MODE=saas`):

```bash
docker compose exec api vultrix-admin bootstrap-super-admin --email operator@example.com
```

---

## Configuration (`.env.example`)

| Variable | Default | Purpose |
|---|---|---|
| `DEPLOYMENT_MODE` | `self_hosted` | Deployment mode (`self_hosted` or `saas`) |
| `ENVIRONMENT` | `development` | Application runtime environment |
| `API_PORT` | `8000` | FastAPI listen port |
| `API_CORS_ORIGINS` | `["http://localhost:5173","http://localhost:3000"]` | Allowed browser origins |
| `DATABASE_URL` | `postgresql+asyncpg://vultrix_app:...@postgres:5432/vultrix` | Runtime `NOBYPASSRLS` Postgres connection string |
| `DATABASE_MIGRATOR_URL` | `postgresql+psycopg://vultrix_migrator:...@postgres:5432/vultrix` | Schema owner connection used by Alembic |
| `REDIS_URL` | `redis://redis:6379/0` | Redis connection for Dramatiq and rate limiting |
| `S3_ENDPOINT_URL` | `http://s3:9000` | S3-compatible artifact endpoint |
| `S3_BUCKET` | `vultrix-artifacts` | Bucket name provisioned by `s3-init` |
| `KMS_BACKEND` | `env` | Master key backend for envelope encryption |
| `KMS_MASTER_KEY_B64` | Base64 32-byte key | Envelope KEK (`python3 -c "import os, base64; print(base64.b64encode(os.urandom(32)).decode())"`) |
| `ALLOW_INTERNAL_SCANNING` | `false` | Global SSRF/RFC1918 network block override flag |
| `GLOBAL_KILL_SWITCH` | `false` | Platform-wide emergency scan pause |
| `AI_ENABLED_GLOBAL` | `false` | Global toggle for optional AI finding enrichment |

---

## Local Development & Verification

### Frontend Checks (`frontend/`)

```bash
cd frontend
npm install
npm run typecheck    # TypeScript strict check
npm run lint         # ESLint across src and tests
npm run test         # Vitest unit & component suite
npm run build        # Production Vite bundle
npm run test:e2e     # Playwright E2E + dark/light @axe-core/playwright AA checks
```

### Backend Checks (`backend/`)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

ruff check src tests alembic
ruff format --check src tests alembic
mypy src
lint-imports
pytest --cov=vultrix --cov-report=term-missing
```

Database migration round-trip verification:

```bash
cd backend
alembic upgrade head
alembic downgrade base
alembic upgrade head
```

---

## Repository Structure & Documentation

```text
VULTRIX/
├── backend/         # FastAPI modular monolith, Alembic migrations, workers, pytest suites
├── frontend/        # React 18, TypeScript, Tailwind CSS v4, Radix UI, Vitest & Playwright suites
├── infra/docker/    # Multi-stage Dockerfiles, Postgres role init, Docker Compose stack
└── docs/            # C4 diagrams, ADRs, threat model, RBAC matrix, OpenAPI outline, roadmap
```

### Architecture & Security Reference Index

- [Architecture & Planning Overview](docs/README.md) · [Contributing Guide](docs/CONTRIBUTING.md) · [Phased Roadmap](docs/roadmap.md)
- **Architecture:** [C4 Context](docs/architecture/c4-context.md) · [C4 Container](docs/architecture/c4-container.md) · [Data Model](docs/architecture/data-model.md) · [Risk Scoring & Pipeline](docs/architecture/risk-scoring-and-pipeline.md) · [Repo Layout](docs/architecture/repo-layout.md)
- **Decisions & Security:** [ADR Index](docs/adr/README.md) · [RBAC Matrix](docs/security/rbac-matrix.md) · [STRIDE Threat Model](docs/security/stride-threat-model.md)
- **API Contracts:** [REST API Outline](docs/api/api-outline.md) · [OpenAPI 3.1 Outline](docs/api/openapi-outline.yaml)
