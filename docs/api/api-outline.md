# REST API Outline & Conventions

VULTRIX is **API-first**: every UI capability is exposed over `/api/v1` and documented via auto-generated OpenAPI 3.1 (`/api/v1/openapi.json`). See [openapi-outline.yaml](openapi-outline.yaml) for the Phase 0 OpenAPI specification skeleton.

---

## Core API Conventions

1. **Tenant Scoping:** All organization-owned endpoints live under `/api/v1/orgs/{org_id}/...`. The path `org_id` MUST match the active API key's `org_id` (if API key auth) and a valid `organization_memberships` record (if JWT auth), and is bound transaction-locally to PostgreSQL `app.current_org_id`.
2. **Authentication Schemes:**
   - Direct workspace mode operates as the active `Workspace Operator` without login/password/JWT flows.
   - `X-API-Key: vlt_live_<prefix>_<secret>` (optional org-scoped, permission-bounded API key authentication for CI/CD and programmatic integrations).
3. **Pagination:** Keyset/cursor pagination (`?cursor=<opaque>&limit=50`, `max 200`) returning `{ "items": [...], "next_cursor": "...", "has_more": bool }` so deep pages over 1M+ findings stay `< 300 ms` p95.
4. **Error Format:** RFC 9457 Problem Details (`application/problem+json`):
   ```json
   {
     "type": "https://vultrix.dev/errors/scope-violation",
     "title": "Target out of verified scope",
     "status": 422,
     "detail": "sub.unverified.example does not belong to a verified root domain.",
     "instance": "/api/v1/orgs/.../scans",
     "request_id": "req_01J..."
   }
   ```
5. **Idempotency & Concurrency:** Mutating async launch endpoints (`POST .../scans`, `POST .../reports`) accept `Idempotency-Key` headers (24h Redis lock/cache). Optimistic concurrency on findings/orgs uses `If-Match` / version check where applicable.
6. **Rate Limiting:** Redis sliding-window rate limits per IP (auth routes), per org/key, and per target scan frequency, returning standard `RateLimit-*` and `Retry-After` headers.

---

## Endpoint Groups

### Health & Observability
- `GET /health/live` — Liveness probe (no DB dependencies).
- `GET /health/ready` — Readiness probe (Postgres, Redis, S3/MinIO checks).
- `GET /metrics` — Prometheus exposition (restricted to internal/ops network).

### M1: Identity Directory & Workspace Operator (`/api/v1/users`)
- `GET /api/v1/users/me` & `PATCH /api/v1/users/me`
- `POST /api/v1/users` (register workspace directory user entry without password/login)

### M1: Organizations, Members, API Keys & Audit (`/api/v1/orgs`)
- `GET /api/v1/orgs` & `POST /api/v1/orgs`
- `GET /api/v1/orgs/{org_id}` & `PATCH /api/v1/orgs/{org_id}` & `DELETE /api/v1/orgs/{org_id}`
- `POST /api/v1/orgs/{org_id}/export` & `POST /api/v1/orgs/{org_id}/kill-switch`
- `GET /api/v1/orgs/{org_id}/members` & `PATCH .../members/{user_id}` & `DELETE .../members/{user_id}`
- `POST /api/v1/orgs/{org_id}/invitations` & `POST /api/v1/invitations/accept`
- `GET /api/v1/orgs/{org_id}/api-keys` & `POST .../api-keys` & `DELETE .../api-keys/{key_id}`
- `GET /api/v1/orgs/{org_id}/audit-logs`

### M2: Scope Verification & Assets (`/api/v1/orgs/{org_id}/domains`, `/assets`)
- `GET /api/v1/orgs/{org_id}/domains` & `POST .../domains`
- `POST /api/v1/orgs/{org_id}/domains/{domain_id}/verify` & `DELETE .../domains/{domain_id}`
- `GET /api/v1/orgs/{org_id}/assets` (filters: `lifecycle_state`, `asset_type`, `criticality`, `exposed`, `q`, `cursor`)
- `GET /api/v1/orgs/{org_id}/assets/{asset_id}` (services, TLS, tech, provenance)
- `PATCH /api/v1/orgs/{org_id}/assets/{asset_id}` (criticality, tags, manual lifecycle override)
- `GET /api/v1/orgs/{org_id}/assets/changes` (snapshot diff events: `new` / `changed` / `removed`)

### M3: Scanning & Profiles (`/api/v1/orgs/{org_id}/scans`, `/scan-profiles`, `/scan-schedules`)
- `GET /api/v1/orgs/{org_id}/scan-profiles` & `POST .../scan-profiles` & `PATCH .../scan-profiles/{id}`
- `GET /api/v1/orgs/{org_id}/scan-schedules` & `POST .../scan-schedules` & `PATCH .../scan-schedules/{id}` & `DELETE .../scan-schedules/{id}`
- `GET /api/v1/orgs/{org_id}/scans` & `POST .../scans` (validates verified scope + non-intrusive/opt-in gate)
- `GET /api/v1/orgs/{org_id}/scans/{scan_id}` (run + job progress, pinned IPs, stats)
- `POST /api/v1/orgs/{org_id}/scans/{scan_id}/cancel` (terminates active sandbox containers, preserves partial findings)
- `GET /api/v1/orgs/{org_id}/scans/{scan_id}/jobs/{job_id}/raw` (streamed raw tool output download)

### M4: CVE Intelligence & Risk Configuration (`/api/v1/intel`, `/risk-weights`)
- `GET /api/v1/intel/cves/{cve_id}` (local NVD/KEV/EPSS/CWE mirror lookup)
- `GET /api/v1/intel/sync-status`
- `GET /api/v1/orgs/{org_id}/risk-weights` & `PUT .../risk-weights`

### M5: Findings, Bulk Triage & Saved Views (`/api/v1/orgs/{org_id}/findings`, `/saved-views`)
- `GET /api/v1/orgs/{org_id}/findings` (filters: `status`, `severity`, `min_risk_score`, `is_kev`, `asset_id`, `cve_id`, `q`, `cursor`)
- `GET /api/v1/orgs/{org_id}/findings/{finding_id}` (full evidence, raw artifact offset ref, risk breakdown, occurrences, status history)
- `POST /api/v1/orgs/{org_id}/findings/{finding_id}/status` (enforces justification & expiry rules)
- `POST /api/v1/orgs/{org_id}/findings/bulk-status` (atomic bulk status workflow)
- `GET /api/v1/orgs/{org_id}/findings/{finding_id}/comments` & `POST .../comments`
- `GET /api/v1/orgs/{org_id}/saved-views` & `POST .../saved-views` & `DELETE .../saved-views/{view_id}`

### M6: AI Enrichment (`/api/v1/orgs/{org_id}/ai`)
- `GET /api/v1/orgs/{org_id}/ai/settings` & `PUT .../ai/settings` (opt-in toggle, allowed provider, model, encrypted key)
- `POST /api/v1/orgs/{org_id}/findings/{finding_id}/ai-enrich` (enqueues async redacted enrichment)
- `GET /api/v1/orgs/{org_id}/findings/{finding_id}/ai-enrich` (returns cached AI JSON marked `ai_generated: true` + redaction summary)

### M7 & M8: Reporting, Analytics & Notifications (`/api/v1/orgs/{org_id}/reports`, `/notifications`)
- `GET /api/v1/orgs/{org_id}/analytics/posture` (risk distribution, MTTR, trends over time)
- `GET /api/v1/orgs/{org_id}/reports` & `POST .../reports` & `GET .../reports/{report_id}/download`
- `GET /api/v1/orgs/{org_id}/notifications/channels` & `POST .../channels` & `POST .../channels/{id}/test` & `DELETE .../channels/{id}`
- `GET /api/v1/orgs/{org_id}/notifications/rules` & `POST .../rules` & `PATCH .../rules/{id}` & `DELETE .../rules/{id}`

### SaaS Platform Operations (`/api/v1/admin` — `super_admin` in `saas` mode only)
- `GET /api/v1/admin/orgs` & `POST /api/v1/admin/orgs/{org_id}/suspend` & `PATCH /api/v1/admin/orgs/{org_id}/quotas`
- `POST /api/v1/admin/kill-switch` (global SaaS scan kill switch)
- `POST /api/v1/admin/intel/sync` (trigger CVE mirror sync)
- `GET /api/v1/admin/audit-logs` (platform-level `org_id IS NULL` events only)
