# RBAC Permission Matrix

VULTRIX enforces Role-Based Access Control (RBAC) server-side via FastAPI dependencies (`require_permission(Permission.X)`) backed by `organization_memberships.role` and validated against scoped API key permissions.

## Role Definitions

1. **Super Administrator (`super_admin`)** — **Cloud SaaS only, outside org scope.** Operates platform infrastructure: org provisioning/suspension, concurrency quotas, global scan kill switch, global CVE feed health, and platform-level audit logs. Does **not** hold implicit read/write access to tenant assets, scan raw artifacts, or findings (blocked by PostgreSQL RLS per `ADR-0002`).
2. **Organization Owner (`org_owner`)** — Full authority over a single organization, including destructive org lifecycle actions (export/delete org), retention configuration, membership/role assignment, white-label MSSP branding, and all security/operational actions.
3. **Security Administrator (`security_admin`)** — Manages security configuration within an organization: verified root domains, scan profiles, intrusive scan opt-in, risk-scoring weights, AI opt-in/provider policy, API keys, notification channels/alert rules, and security audit reads. Cannot delete the org or alter Owner memberships.
4. **Security Analyst (`security_analyst`)** — Day-to-day security operations: runs passive/standard scans, cancels active scans, promotes/retires assets, tags asset criticality, triages findings (`open`, `acknowledged`, `in_remediation`, `accepted_risk`, `false_positive`), triggers AI enrichment, and generates reports. Cannot approve intrusive scan profiles, alter org-wide risk weights, or manage members/API keys.
5. **Developer (`developer`)** — Engineering remediation workflow: views assets, services, and findings; reads AI remediation guidance and evidence; comments on findings; updates finding status strictly across remediation transitions (`acknowledged`, `in_remediation`, `fixed`). Cannot mark `accepted_risk` or `false_positive`, configure scope, or run scans.
6. **Read-only Viewer (`viewer`)** — Read-only access to dashboards, asset inventory, findings summaries, and generated reports. Cannot view sensitive secrets/configs, trigger jobs, or mutate state.

---

## Permission Matrix (`Role × Action`)

Legend: **Y** = Permitted, **N** = Denied (`403 Forbidden`), **C** = Conditional (explicit constraint noted).

| Domain | Action / Permission | `super_admin` (SaaS) | `org_owner` | `security_admin` | `security_analyst` | `developer` | `viewer` |
|---|---|---:|---:|---:|---:|---:|---:|
| **Platform (SaaS)** | `platform:orgs:provision_suspend` | **Y** | N | N | N | N | N |
| | `platform:quotas:configure` | **Y** | N | N | N | N | N |
| | `platform:kill_switch:toggle` | **Y** | N | N | N | N | N |
| | `platform:intel:manage_sync` | **Y** | N | N | N | N | N |
| | `platform:audit:read` (`org_id IS NULL`) | **Y** | N | N | N | N | N |
| **Organization** | `org:read` | N | **Y** | **Y** | **Y** | **Y** | **Y** |
| | `org:update_settings_retention` | N | **Y** | N | N | N | N |
| | `org:branding:manage` (MSSP white-label) | N | **Y** | **Y** | N | N | N |
| | `org:data:export` | N | **Y** | N | N | N | N |
| | `org:delete` | N | **Y** | N | N | N | N |
| | `org:kill_switch:toggle` (org-level pause) | N | **Y** | **Y** | N | N | N |
| **Members & Keys** | `members:read` | N | **Y** | **Y** | **Y** | N | N |
| | `members:invite_remove` | N | **Y** | **C** (non-owner) | N | N | N |
| | `members:assign_role` | N | **Y** | **C** (non-owner) | N | N | N |
| | `api_keys:read` | N | **Y** | **Y** | **C** (own keys) | N | N |
| | `api_keys:create_revoke` | N | **Y** | **Y** | N | N | N |
| | `audit_logs:read` (org-scoped) | N | **Y** | **Y** | N | N | N |
| **Scope & Assets** | `domains:read` | N | **Y** | **Y** | **Y** | **Y** | **Y** |
| | `domains:register_verify_delete` | N | **Y** | **Y** | N | N | N |
| | `assets:read` | N | **Y** | **Y** | **Y** | **Y** | **Y** |
| | `assets:update_criticality_tags` | N | **Y** | **Y** | **Y** | N | N |
| | `assets:lifecycle_override` | N | **Y** | **Y** | **Y** | N | N |
| **Scanning** | `scan_profiles:read` | N | **Y** | **Y** | **Y** | **Y** | **Y** |
| | `scan_profiles:manage` | N | **Y** | **Y** | N | N | N |
| | `scans:read` | N | **Y** | **Y** | **Y** | **Y** | **Y** |
| | `scans:run_passive_standard` | N | **Y** | **Y** | **Y** | N | N |
| | `scans:run_intrusive` (opt-in + reason) | N | **Y** | **Y** | N | N | N |
| | `scans:cancel` | N | **Y** | **Y** | **Y** | N | N |
| | `scan_schedules:manage` | N | **Y** | **Y** | **C** (non-intrusive) | N | N |
| | `scans:raw_artifacts:read` | N | **Y** | **Y** | **Y** | **C** (non-secret evidence) | N |
| **Findings & Risk** | `findings:read` | N | **Y** | **Y** | **Y** | **Y** | **Y** |
| | `findings:comment` | N | **Y** | **Y** | **Y** | **Y** | N |
| | `findings:transition_remediation` (`acknowledged`, `in_remediation`, `fixed`) | N | **Y** | **Y** | **Y** | **Y** | N |
| | `findings:transition_triage` (`accepted_risk` + expiry, `false_positive` + reason) | N | **Y** | **Y** | **Y** | N | N |
| | `findings:verify_fixed_rescan` | N | **Y** | **Y** | **Y** | N | N |
| | `risk_weights:configure` | N | **Y** | **Y** | N | N | N |
| | `saved_views:manage_shared` | N | **Y** | **Y** | **Y** | N | N |
| **AI Enrichment** | `ai:policy_provider:configure` | N | **Y** | **Y** | N | N | N |
| | `ai:enrichment:trigger` | N | **Y** | **Y** | **Y** | **Y** | N |
| | `ai:enrichment:read` | N | **Y** | **Y** | **Y** | **Y** | **Y** |
| **Reports & Alerts** | `reports:read_download` | N | **Y** | **Y** | **Y** | **Y** | **Y** |
| | `reports:generate` | N | **Y** | **Y** | **Y** | N | N |
| | `notifications:manage` (channels & rules) | N | **Y** | **Y** | N | N | N |

---

## Server-Side Enforcement Rules

1. **Deny by default:** Every endpoint explicitly declares required permissions; missing annotation fails startup contract tests in CI.
2. **Last Owner invariant:** An organization must always retain at least one active `org_owner`; demoting or removing the last `org_owner` returns `409 Conflict`.
3. **API Key Scope Intersection:** When authenticating with an org-scoped API key, effective permissions are `creating_role_permissions ∩ api_key.scopes_json`. API keys **cannot** perform `org:delete`, `members:assign_role`, `api_keys:create_revoke`, or `scans:run_intrusive` unless explicitly provisioned as an admin-scoped key by an `org_owner`/`security_admin` (and `org:delete` is permanently disallowed via API keys—it requires direct workspace operator access rather than an `X-API-Key` header).
4. **Intrusive Scan Gate:** Launching any scan with `intrusiveness_level == 'intrusive'` fails unless:
   - Caller holds `scans:run_intrusive`,
   - Request explicitly passes `intrusive_opt_in: true` and non-empty `intrusive_justification`,
   - Target assets are `confirmed` under `verified` `root_domains`,
   - Action writes an immutable `audit_logs` entry before enqueueing.
5. **Status Transition Constraints:**
   - Transitioning to `accepted_risk` requires both non-empty `justification` AND a future `accepted_risk_expires_at` (`<= 365 days`).
   - Transitioning to `false_positive` requires non-empty `justification`.
   - Transitioning to `verified_fixed` is performed only by the rescan correlation engine (or `security_analyst`+ referencing a clean post-fix `scan_run_id`).
6. **Self-Hosted Instance Administration:** In `self_hosted` mode, `super_admin` routes are disabled (`404`). Instance-level actions (offline CVE intel bundle import, internal RFC1918 scanning opt-in via env/config, bootstrap owner creation) are executed strictly through the authenticated server CLI (`vultrix-admin`).
