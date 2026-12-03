# ADR-0002: PostgreSQL Row-Level Security & Repository Tenancy

## Status
Accepted

## Context
VULTRIX is multi-tenant at every layer. Any bug in an endpoint, query helper, or background worker must never allow one organization to read or mutate another organization's verified domains, assets, scan results, findings, reports, or audit logs.

## Decision Drivers
- Defense-in-depth tenant isolation designed into the first Alembic migration.
- Guarantee fail-closed behavior if a developer forgets a `WHERE org_id = ...` clause.
- Maintain clean separation between SaaS-only `Super Administrator` platform operations and org-scoped customer data.

## Considered Options
1. **Application-layer `WHERE org_id = ?` filtering only:**
   - *Pros:* Simple SQLAlchemy queries.
   - *Cons:* Single missed filter or raw SQL query causes cross-tenant data breach.
2. **Schema-per-tenant or Database-per-tenant:**
   - *Pros:* Physical schema separation.
   - *Cons:* Alembic migrations across hundreds of schemas degrade deployment speed and complicate connection pooling (PgBouncer) and cross-org platform analytics.
3. **Shared Schema + PostgreSQL `FORCE ROW LEVEL SECURITY` + Repository Enforcement (Recommended):**
   - *Pros:* Both application repository checks AND Postgres kernel-enforced RLS policies gate every row; scales cleanly to 100+ orgs and 1M+ findings with composite `(org_id, ...)` B-tree indexes.

## Decision
Use a **shared PostgreSQL 16 schema with `org_id NOT NULL` on all tenant-owned tables, `ENABLE` + `FORCE ROW LEVEL SECURITY`, and dual repository-layer `org_id` filtering**.

**Recommendation rationale:** Pairing mandatory repository-layer `org_id` scoping with PostgreSQL `FORCE ROW LEVEL SECURITY` on a `NOBYPASSRLS` application role guarantees fail-closed tenant isolation even if application query code contains a bug.

## Implementation Notes
- Database roles:
  - `vultrix_migrator`: Owns schema and runs Alembic migrations.
  - `vultrix_app`: Used by API and workers; explicitly created `NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS`.
- Session binding per transaction: Every DB unit-of-work executes `SELECT set_config('app.current_org_id', :org_id, true)` (`is_local=true`, transaction-scoped so pooled connections never retain stale tenant state).
- Fail-closed RLS expression: `org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid` — returns zero rows when `app.current_org_id` is unset or empty.
- Global read-only tables (`cve_records`, `osv_records`, `cwe_catalog`, `intel_sync_runs`) and auth identity tables (`users`, `user_sessions`, tokens) are excluded from `org_id` RLS, with `organization_memberships` gated by `app.current_user_id` during org discovery and `app.current_org_id` inside org context.
- `Super Administrator` (SaaS only) operates strictly on platform tables/metadata and does not receive RLS bypass access to customer findings or raw artifacts.

## Consequences
- **Positive:** Provable cross-tenant isolation tested directly in CI against raw SQL and API routes.
- **Negative:** Background workers processing jobs must explicitly initialize transaction-local `app.current_org_id` before accessing tenant rows.
- **Mitigation:** Dramatiq middleware and repository session helpers require an explicit `TenantContext(org_id)` parameter.
