# Data Model & Multi-Tenant Architecture (ERD)

VULTRIX uses PostgreSQL 16 as its relational store and local CVE intelligence mirror. Every tenant-owned table includes `org_id UUID NOT NULL` and enforces PostgreSQL `FORCE ROW LEVEL SECURITY` (`ADR-0002`).

---

## Entity-Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ USER_SESSIONS : holds
    USERS ||--o{ ORGANIZATION_MEMBERSHIPS : belongs_to
    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERSHIPS : has
    ORGANIZATIONS ||--o{ ORGANIZATION_INVITATIONS : sends
    ORGANIZATIONS ||--o{ API_KEYS : scopes
    ORGANIZATIONS ||--o{ AUDIT_LOGS : records

    ORGANIZATIONS ||--o{ ROOT_DOMAINS : owns
    ROOT_DOMAINS ||--o{ ASSETS : anchors
    ASSETS ||--o{ ASSET_PROVENANCES : observed_by
    ASSETS ||--o{ ASSET_SERVICES : exposes
    ORGANIZATIONS ||--o{ ASSET_SNAPSHOTS : captures
    ASSET_SNAPSHOTS ||--o{ ASSET_CHANGE_EVENTS : diffs

    ORGANIZATIONS ||--o{ SCAN_PROFILES : configures
    ORGANIZATIONS ||--o{ SCAN_SCHEDULES : schedules
    SCAN_PROFILES ||--o{ SCAN_RUNS : defines
    SCAN_SCHEDULES ||--o{ SCAN_RUNS : triggers
    SCAN_RUNS ||--o{ SCAN_JOBS : executes

    ASSETS ||--o{ FINDINGS : affects
    ASSET_SERVICES ||--o{ FINDINGS : located_on
    CVE_RECORDS ||--o{ FINDINGS : enriches
    CWE_CATALOG ||--o{ FINDINGS : classifies
    FINDINGS ||--o{ FINDING_OCCURRENCES : observed_in
    SCAN_JOBS ||--o{ FINDING_OCCURRENCES : produces
    FINDINGS ||--o{ FINDING_STATUS_EVENTS : transitions
    FINDINGS ||--o{ FINDING_COMMENTS : discusses
    FINDINGS ||--o{ AI_ENRICHMENTS : explains

    ORGANIZATIONS ||--o{ SAVED_VIEWS : stores
    ORGANIZATIONS ||--o{ REPORTS : generates
    ORGANIZATIONS ||--o{ NOTIFICATION_CHANNELS : configures
    ORGANIZATIONS ||--o{ ALERT_RULES : defines
    ALERT_RULES ||--o{ NOTIFICATION_DELIVERIES : dispatches
    NOTIFICATION_CHANNELS ||--o{ NOTIFICATION_DELIVERIES : delivers

    USERS {
        uuid id PK
        citext email UK
        text password_hash
        text full_name
        timestamptz email_verified_at
        boolean mfa_enabled
        bytea mfa_totp_secret_enc
        boolean is_super_admin
        int failed_login_count
        timestamptz locked_until
        text status
        timestamptz created_at
    }

    USER_SESSIONS {
        uuid id PK
        uuid user_id FK
        uuid token_family_id
        text refresh_token_hash UK
        boolean mfa_verified
        inet ip_address
        text user_agent
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    ORGANIZATIONS {
        uuid id PK
        text name
        text slug UK
        text status
        int retention_days
        boolean internal_scan_allowed
        boolean ai_enabled
        bytea ai_provider_config_enc
        jsonb risk_weights_json
        jsonb branding_json
        int max_concurrent_scans
        boolean kill_switch_paused
        timestamptz created_at
    }

    ORGANIZATION_MEMBERSHIPS {
        uuid id PK
        uuid org_id FK
        uuid user_id FK
        text role
        text status
        uuid invited_by FK
        timestamptz created_at
    }

    API_KEYS {
        uuid id PK
        uuid org_id FK
        uuid created_by_user_id FK
        text name
        text key_prefix
        text key_hash UK
        jsonb scopes_json
        timestamptz expires_at
        timestamptz last_used_at
        timestamptz revoked_at
    }

    AUDIT_LOGS {
        uuid id PK
        uuid org_id FK "Nullable for platform-level events"
        uuid actor_user_id
        uuid actor_api_key_id
        text actor_type
        text action
        text resource_type
        text resource_id
        inet ip_address
        text user_agent
        text outcome
        jsonb details_json
        timestamptz created_at
    }

    ROOT_DOMAINS {
        uuid id PK
        uuid org_id FK
        text domain
        text verification_method "dns_txt | http_well_known"
        text verification_token
        text status "pending | verified | failed | revoked"
        timestamptz verified_at
        timestamptz next_reverify_at
    }

    ASSETS {
        uuid id PK
        uuid org_id FK
        uuid root_domain_id FK
        text asset_type "domain | subdomain | ip | url | service | cloud_resource"
        text canonical_value
        text display_value
        text lifecycle_state "candidate | confirmed | stale | retired"
        numeric confidence_score
        text criticality "low | medium | high | critical"
        boolean internet_exposed
        boolean is_wildcard_dns
        text cdn_provider
        jsonb tags_json
        timestamptz first_seen_at
        timestamptz last_seen_at
        timestamptz last_verified_at
    }

    ASSET_SERVICES {
        uuid id PK
        uuid org_id FK
        uuid asset_id FK
        int port
        text protocol
        text transport
        text service_name
        text service_product
        text service_version
        text cpe
        jsonb tls_json
        int http_status
        jsonb http_tech_json
        text banner_hash
        timestamptz last_seen_at
    }

    ASSET_CHANGE_EVENTS {
        uuid id PK
        uuid org_id FK
        uuid snapshot_id FK
        uuid scan_run_id FK
        uuid asset_id FK
        text change_type "new | changed | removed"
        jsonb diff_json
        timestamptz detected_at
    }

    SCAN_PROFILES {
        uuid id PK
        uuid org_id FK "Nullable for global system profiles"
        text name
        text intrusiveness_level "passive | standard | intrusive"
        jsonb tools_json
        int rate_limit_rps
        int max_depth
        boolean is_system
    }

    SCAN_SCHEDULES {
        uuid id PK
        uuid org_id FK
        uuid profile_id FK
        text name
        jsonb target_scope_json
        text cron_expr
        text timezone
        boolean enabled
        timestamptz next_run_at
        timestamptz last_run_at
    }

    SCAN_RUNS {
        uuid id PK
        uuid org_id FK
        uuid schedule_id FK
        uuid profile_id FK
        uuid initiated_by_user_id
        uuid initiated_by_api_key_id
        boolean intrusive_opt_in
        text intrusive_justification
        text status "queued | validating | running | partial | completed | failed | cancelling | cancelled"
        jsonb target_snapshot_json
        jsonb pinned_ips_json
        timestamptz started_at
        timestamptz finished_at
    }

    SCAN_JOBS {
        uuid id PK
        uuid org_id FK
        uuid scan_run_id FK
        text adapter_name
        text tool_version
        text queue_name
        text status
        text idempotency_key UK
        int attempt_count
        text worker_id
        text container_id
        text raw_artifact_key
        text raw_artifact_sha256
        jsonb stats_json
        timestamptz started_at
        timestamptz finished_at
    }

    CVE_RECORDS {
        text cve_id PK
        text description
        numeric cvss_v3_score
        text cvss_v3_vector
        numeric cvss_v4_score
        numeric epss_score
        numeric epss_percentile
        boolean is_kev
        date kev_due_date
        jsonb cwe_ids_json
        jsonb affected_cpes_json
        timestamptz modified_at
    }

    CWE_CATALOG {
        text cwe_id PK
        text name
        text description
    }

    FINDINGS {
        uuid id PK
        uuid org_id FK
        uuid asset_id FK
        uuid asset_service_id FK
        text fingerprint_sha256
        text title
        text source_tool
        text check_id
        text template_version
        text cve_id FK
        text cwe_id FK
        text severity
        numeric detection_confidence
        text status "open | acknowledged | in_remediation | fixed | verified_fixed | accepted_risk | false_positive"
        text status_reason
        timestamptz accepted_risk_expires_at
        int risk_score
        jsonb risk_breakdown_json
        timestamptz first_seen_at
        timestamptz last_seen_at
        int occurrence_count
    }

    FINDING_OCCURRENCES {
        uuid id PK
        uuid org_id FK
        uuid finding_id FK
        uuid scan_run_id FK
        uuid scan_job_id FK
        int port
        text normalized_path
        text normalized_param
        text evidence_summary
        text raw_artifact_key
        text raw_artifact_offset
        timestamptz detected_at
    }

    FINDING_STATUS_EVENTS {
        uuid id PK
        uuid org_id FK
        uuid finding_id FK
        uuid actor_user_id
        text from_status
        text to_status
        text justification
        timestamptz expires_at
        timestamptz created_at
    }

    AI_ENRICHMENTS {
        uuid id PK
        uuid org_id FK
        uuid finding_id FK
        text fingerprint_sha256
        text enrichment_type
        text prompt_version
        text provider_type
        text model_name
        jsonb redaction_summary_json
        jsonb output_json
        boolean is_ai_generated
        timestamptz created_at
    }

    REPORTS {
        uuid id PK
        uuid org_id FK
        uuid requested_by_user_id
        text report_type
        text format
        jsonb filters_json
        boolean white_label_applied
        text artifact_key
        text status
        timestamptz created_at
    }

    NOTIFICATION_CHANNELS {
        uuid id PK
        uuid org_id FK
        text name
        text channel_type
        bytea config_enc
        bytea dek_enc
        text key_version
        boolean enabled
    }

    ALERT_RULES {
        uuid id PK
        uuid org_id FK
        text name
        jsonb event_types_json
        int min_risk_score
        jsonb channel_ids_json
        boolean enabled
    }

    NOTIFICATION_DELIVERIES {
        uuid id PK
        uuid org_id FK
        uuid alert_rule_id FK
        uuid channel_id FK
        text event_type
        text status
        int attempt_count
        text last_error
        timestamptz delivered_at
    }
```

---

## Tenancy & RLS Policy Classification

| Table Group | Tables | RLS Strategy |
|---|---|---|
| **Tenant-Owned Tables** | `root_domains`, `assets`, `asset_provenances`, `asset_services`, `asset_snapshots`, `asset_change_events`, `scan_schedules`, `scan_runs`, `scan_jobs`, `findings`, `finding_occurrences`, `finding_status_events`, `finding_comments`, `saved_views`, `ai_enrichments`, `reports`, `notification_channels`, `alert_rules`, `notification_deliveries`, `api_keys`, `organization_invitations` | `ENABLE` + `FORCE ROW LEVEL SECURITY`. Policy: `org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid`. |
| **Hybrid System + Tenant** | `scan_profiles` | `SELECT`: `is_system = true OR org_id = current_org`. `INSERT/UPDATE/DELETE`: `is_system = false AND org_id = current_org`. |
| **Append-Only Audit** | `audit_logs` | `SELECT`: `org_id = current_org` (platform audit rows `org_id IS NULL` readable only via dedicated SaaS admin read view). `INSERT` allowed; `UPDATE`/`DELETE` blocked via DB trigger + revoked privileges. |
| **Membership & Org Registry** | `organizations`, `organization_memberships` | `SELECT` permitted when `id = current_org` or `user_id = current_user` (for login org switcher); mutations restricted to `org_id = current_org`. |
| **Global Auth & Intel Mirror** | `users`, `user_sessions`, `email_verification_tokens`, `password_reset_tokens`, `cve_records`, `osv_records`, `cwe_catalog`, `intel_sync_runs` | No `org_id`. Intel mirror tables are read-only for `vultrix_app` in API handlers and writable only by `intel_sync` worker / `vultrix-admin` CLI. |

---

## Key Uniqueness, Indexing & Scale Design (100+ Orgs, 10k+ Assets/Org, 1M+ Findings)

- **Composite Tenant Indexes:** All primary lookup indexes lead with `org_id`:
  - `assets`: `UNIQUE (org_id, asset_type, canonical_value)`, plus `(org_id, lifecycle_state, last_seen_at DESC)`.
  - `findings`: `UNIQUE (org_id, fingerprint_sha256)`, plus covering index `(org_id, status, risk_score DESC, id)` for fast keyset cursor pagination under 300 ms p95.
  - `finding_occurrences`: `(org_id, finding_id, detected_at DESC)`.
  - `audit_logs`: Monthly range partitioning on `created_at` (planned in Phase 7 hardening) with `(org_id, created_at DESC)`.
- **Data Retention & Org Deletion:**
  - `organizations.retention_days` drives scheduled archival/pruning of expired `scan_jobs`, `finding_occurrences`, and raw S3 artifacts.
  - Full org export streams NDJSON/JSON + artifact manifest; org deletion triggers cascade purge across PostgreSQL, Redis keys, and `orgs/{org_id}/` S3 prefix.
