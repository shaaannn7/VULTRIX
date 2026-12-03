# Contributing to VULTRIX

Thank you for contributing to VULTRIX. Every change must adhere to strict multi-tenancy isolation, non-intrusive scanning defaults, and clean modular monolith boundaries.

## Local Prerequisites

- Python `3.12+` (`uv` or `venv`)
- Node.js `22+` (`npm`)
- Docker & Docker Compose v2 (for Compose quickstart) or local PostgreSQL `16+` & Redis `7+`

## Quickstart (Docker Compose)

```bash
cp .env.example .env
docker compose up --build -d
```

Services started:
- Web UI: `http://localhost:5173`
- API + OpenAPI docs: `http://localhost:8000/api/v1/docs`
- MinIO Console: `http://localhost:9001`

## Backend Development & Checks

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

# Lint, strict typecheck, and module boundary check
ruff check src tests alembic
ruff format --check src tests alembic
mypy src
lint-imports

# Run unit, integration, and security tests (target >=80% domain coverage)
pytest --cov=vultrix --cov-report=term-missing
```

## Reversible Database Migrations

Always use `DATABASE_MIGRATOR_URL` (`vultrix_migrator`) for schema migrations and verify reversibility:

```bash
cd backend
alembic upgrade head
alembic downgrade base
alembic upgrade head
```

Every new tenant-owned table MUST include `org_id UUID NOT NULL` and enable `FORCE ROW LEVEL SECURITY` in the same migration (`ADR-0002`).

## Frontend Development & Checks

```bash
cd frontend
npm install
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e
```

## Module Boundary Rules

- `vultrix.core` must never import from `vultrix.modules`.
- Domain modules (`identity`, `organizations`, and Phase 2–6 modules) must never import another module's internal `models.py` or `repository.py`. Cross-module contracts are wired via protocols in `vultrix.deps`.
- `lint-imports` enforces these rules automatically in CI.
