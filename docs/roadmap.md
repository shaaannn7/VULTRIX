# VULTRIX Delivery Roadmap (Phases 0–7)

Each phase ships vertically with linting, type checking, 80%+ domain unit coverage, integration/security tests, and updated documentation. No stubs are ever presented as finished work.

---

## Phase 0: Architecture and Planning *(Completed)*
- **Deliverables:** C4 Context & Container diagrams, 10 ADRs, Multi-tenant ERD, Normalization/Scoring specification, Repository layout, RBAC permission matrix, Platform & Scan Engine STRIDE threat models, REST API & OpenAPI 3.1 outline, Roadmap.
- **Exit Gate:** Architecture baseline signed off.

---

## Phase 1: Foundation *(Completed)*
- **Scope:** Repository bootstrap, CI pipelines, Docker Compose stack, Core kernel, Identity & Auth, Organizations, RBAC, Postgres RLS tenancy, Immutable Audit Log.
- **Key Deliverables:**
  - `pyproject.toml`, `ruff`, `mypy`, `import-linter`, `pytest`, `alembic` (dual DB roles: `vultrix_migrator`, `vultrix_app`), GitHub Actions CI (`ci-backend`, `ci-frontend`, `ci-security`).
  - `docker-compose.yml` (Postgres 16, Redis 7, RustFS S3-compatible object store, API, Scheduler, Worker, Frontend shell).
  - M1 Identity & Workspace Operator: direct workspace operator provisioning (`operator@vultrix.local`), API key management (`vlt_live_...` HMAC-SHA256), envelope crypto (`core/crypto.py`), without interactive login/registration/MFA.
  - M1 Orgs & RBAC: org creation, invitations, 6-role permission enforcement, append-only `audit_logs` with DB immutability trigger.
  - Base React + TypeScript + Tailwind + Radix UI shell with dark mode, direct workspace loading, and org switcher.
- **Exit Verification:** Cross-tenant RLS tests (API + raw SQL), API key scope & auth enforcement tests, RBAC matrix tests, `audit_logs` immutability test, clean-checkout `README` quickstart check.

---

## Phase 2: Asset Discovery & Normalization
- **Scope:** Verified root scope, discovery adapters, sandbox runner MVP, normalization engine, snapshot diffs, inventory UI.
- **Key Deliverables:**
  - M2 Ownership verification: DNS TXT & HTTP `/.well-known/vultrix-verify.txt` verifier + periodic re-verification scheduler task.
  - Sandbox runner (Docker socket proxy + non-root RO containers + IP pinning + initial egress guard).
  - Discovery adapters + fixture-tested parsers: `subfinder`, `amass` (passive default; active opt-in), `httpx`, `katana` (depth/rate/scope limited).
  - Asset normalization engine: canonicalization, wildcard DNS detection, CDN classification, reachability verification, `candidate -> confirmed -> stale -> retired` lifecycle, `asset_snapshots` & `asset_change_events` (`new`/`changed`/`removed`).
  - Frontend: Domain-verification onboarding wizard, asset inventory table (filters, criticality tagging, lifecycle view, change history).
- **Exit Verification:** Recorded fixture parser tests for every discovery tool, wildcard DNS unit tests, out-of-scope rejection tests at scheduler/worker, Playwright domain-verification & inventory e2e + axe-core a11y checks.

---

## Phase 3: Vulnerability Detection & CVE Intelligence Mirror
- **Scope:** Full sandbox hardening & DNS rebinding protection, detection adapters, misconfig checks, local CVE mirror.
- **Key Deliverables:**
  - Hardened `egressProxy` blocking loopback, RFC1918, link-local, CGNAT, and `169.254.169.254` (with self-hosted override flag), plus scan cancellation terminating active containers immediately (`container_id` kill path).
  - Detection adapters + fixture-tested parsers: `nmap` (safe scripts & default ports), `nuclei` (pinned curated safe template tags; intrusive opt-in gate).
  - Built-in safe misconfiguration checks: security headers, TLS checks, exposed panels/files, cookie/CORS issues, SPF/DKIM/DMARC, dangling DNS / takeover candidates.
  - M4 Local CVE mirror (`intel_sync` worker + `vultrix-admin intel import` offline bundle): NVD, CISA KEV, FIRST EPSS, OSV, CWE; CPE-to-CVE matcher.
  - Frontend: Scan configuration wizard displaying exact tools & intrusiveness level, live run progress & cancel button.
- **Exit Verification:** DNS rebinding TOCTOU & metadata SSRF tests, container hardening inspection tests, CLI injection tests, Nmap/Nuclei/misconfig fixture parser tests, air-gapped CVE bundle import integration test.

---

## Phase 4: Findings Management, Correlation & Risk Scoring
- **Scope:** Deduplication, remediation workflow, explainable risk scoring, findings analyst UI.
- **Key Deliverables:**
  - M5 Correlation engine: SHA-256 fingerprinting across tools/scans, regression reopening (`fixed -> open`), post-fix rescan verification (`fixed -> verified_fixed`).
  - Status workflow (`open`, `acknowledged`, `in_remediation`, `fixed`, `verified_fixed`, `accepted_risk` with expiry scheduler, `false_positive` with justification).
  - Deterministic 0–100 explainable risk scorer (`risk_breakdown_json`) + org-configurable factor weights.
  - Frontend: Findings table (bulk status actions, saved views, risk score badges), Finding detail view (redacted evidence, raw artifact reference, breakdown chart, timeline/comments).
- **Exit Verification:** Dedup/regression/expiry unit & integration tests, risk-weight math tests, `< 300 ms` p95 benchmark on seeded 100k+ finding dataset, Playwright bulk triage e2e tests.

---

## Phase 5: Reporting, Monitoring, Alerts & API Keys
- **Scope:** Analytics, multi-format reports, scheduled scans, notifications, scoped API keys.
- **Key Deliverables:**
  - M1/API Keys: Org-scoped API keys (`vlt_live_...`), scope-intersection enforcement, UI management.
  - M7 Reporting & Analytics: Posture dashboard, trends & MTTR metrics, PDF/HTML/CSV/JSON report generation, scheduled reports, MSSP white-label branding.
  - M8 Continuous Monitoring: Recurring `scan_schedules`, diff-based alerts (`new` critical findings, asset changes, KEV matches), notification channels (Email/SMTP, Webhook with SSRF guard, Slack, Teams) with envelope-encrypted secrets and retry logs.
- **Exit Verification:** Webhook SSRF tests, HTML/PDF XSS escaping tests, scheduled scan & alert dispatch integration tests, API key scope & expiry security tests.

---

## Phase 6: AI Intelligence Layer
- **Scope:** Provider abstraction, redaction engine, async enrichment workers, UI panel.
- **Key Deliverables:**
  - M6 `AIProvider` abstraction supporting Anthropic, OpenAI, and local Ollama / OpenAI-compatible endpoints.
  - Deterministic redactor stripping hostnames, IPs, emails, tokens/secrets, and sensitive raw payloads + audit summary (`redaction_summary_json`).
  - Versioned prompt templates, Pydantic/JSON Schema output validation, fingerprint-keyed enrichment cache, `ai_generated=true` provenance badge everywhere.
  - Enrichments: plain-language explanation, tech-tailored remediation, executive report summary, read-only false-positive triage suggestions.
  - Frontend: Org AI opt-in & provider settings, Finding detail AI panel with clear AI labeling and graceful disabled/offline state.
- **Exit Verification:** Redaction suite against secret/IP/domain leaks, prompt-injection guardrail tests, graceful degradation tests when AI is disabled or offline.

---

## Phase 7: Hardening, Packaging & Release
- **Scope:** Production security verification, performance tuning, Kubernetes/Helm packaging, backups/restore, complete documentation.
- **Key Deliverables:**
  - Load/scale validation targeting 100+ orgs, 10k+ assets/org, 1M+ findings, `< 300 ms` read API p95; `audit_logs` monthly partitioning.
  - Automated security suite: Semgrep SAST, `pip-audit`, Trivy container scans, CycloneDX SBOM generation, OWASP ASVS Level 2 verification report.
  - Tested backup & restore scripts/procedures for Postgres + MinIO + KMS key backup.
  - Production `docker-compose.prod.yml` and Kubernetes Helm chart (`infra/helm/vultrix/`).
  - Full documentation suite: `admin-guide.md`, `user-guide.md`, `runbook.md`, `CONTRIBUTING.md`, finalized API reference.
- **Exit Verification:** Full CI + E2E + security + backup/restore drill passing from clean checkout.

---

## Post-V1 / Explicit Later-Phase Scope
Per project requirements, these capabilities are architected for cleanly via interfaces (`AuthProvider`, `CloudConnector`, `TicketingSink`) and deferred until after Phase 7 (or scheduled as Phase 8 extensions):
- **OIDC / SAML 2.0 Enterprise SSO** (`modules/identity`)
- **Cloud Asset Inventory (AWS / Azure / GCP read-only)** (`modules/assets`)
- **Ticketing Integrations (Jira, GitHub Issues)** (`modules/notifications`)
