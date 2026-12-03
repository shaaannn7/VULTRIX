# C4 System Context: VULTRIX

## System Overview

### Short Description
VULTRIX is an authorized vulnerability discovery, asset intelligence, and remediation management platform that orchestrates mature security scanners, normalizes and prioritizes risk deterministically, and enriches findings with optional redacted AI analysis.

### Long Description
VULTRIX provides security teams, MSSPs, and engineering organizations with a single platform to verify ownership of digital assets, orchestrate sandboxed discovery and vulnerability detection pipelines, correlate and deduplicate findings across tools, score risk using a local mirror of authoritative CVE/KEV/EPSS feeds, and drive remediation workflows and reporting. It deploys identically as a multi-tenant Cloud SaaS or a self-hosted (including air-gapped) enterprise instance from one codebase.

---

## Personas

| Persona | Type | Scope | Description & Primary Goals | Key Features Used |
|---|---|---|---|---|
| **Super Administrator** | Human | Platform (SaaS only) | Operates the multi-tenant SaaS deployment outside any single org. Monitors system health, manages org provisioning/quotas, triggers global scan kill switches, and maintains global CVE feeds. | SaaS org lifecycle, quotas, global kill switch, CVE feed monitoring |
| **Self-Hosted Admin** | Human | Instance (Self-hosted) | Operates an enterprise or air-gapped instance via CLI/config. Imports offline CVE bundles, manages KMS keys, and optionally authorizes internal RFC1918 scanning. | Admin CLI, offline CVE import, internal-scan policy |
| **Organization Owner** | Human | Organization | Owns organizational billing/settings, data export/deletion, retention policies, member roles, AI opt-in, and white-label MSSP branding. | Org settings, RBAC assignment, data export/retention, branding |
| **Security Administrator** | Human | Organization | Configures verified root domains, scan profiles (including intrusive opt-ins), risk-scoring weights, notification channels, and API keys. | Domain verification, scan config, risk weights, alert channels |
| **Security Analyst** | Human | Organization | Executes authorized scans, triages findings, validates false positives/accepted risk, reviews AI summaries, and generates reports. | Scan wizard, finding triage, asset inventory, reports, AI panel |
| **Developer** | Human | Organization | Reviews assigned assets and findings, follows tailored remediation guidance, and marks issues `fixed` for rescan verification. | Findings detail, remediation workflow, read-only asset view |
| **Read-only Viewer** | Human | Organization | Consumes dashboards, risk trends, and exported executive/technical reports without mutating state. | Dashboards, reports, read-only inventory |
| **CI/CD & Automation Client** | Programmatic | Organization | Automated pipelines or SOAR tools authenticating via org-scoped API keys to trigger scheduled/CI scans and query findings/reports. | REST API (`/api/v1/orgs/{org_id}/...`), scoped API keys |

---

## System Context Diagram

```mermaid
C4Context
    title System Context Diagram — VULTRIX Platform

    Person(orgOwnerAdmin, "Org Owner / Security Admin", "Verifies domains, sets policies, manages members and scan configs")
    Person(analystDev, "Security Analyst / Developer", "Launches authorized scans, triages findings, tracks remediation")
    Person(viewer, "Read-only Viewer", "Views dashboards and downloads security reports")
    Person(saasOp, "Super Administrator (SaaS)", "Operates SaaS platform, quotas, and global kill switch (outside org scope)")
    System_Ext(cicd, "CI/CD & Automation Clients", "Calls REST API using org-scoped API keys")

    System(vultrix, "VULTRIX Platform", "Authorized asset discovery, sandboxed vulnerability detection, CVE correlation, risk scoring, reporting, and optional redacted AI enrichment")

    System_Ext(targets, "Authorized Org Target Assets", "Verified domains, subdomains, IPs, HTTP services, TLS endpoints")
    System_Ext(cveFeeds, "CVE & Threat Intel Feeds", "NVD, CISA KEV, FIRST EPSS, OSV, MITRE CWE (online sync or air-gap bundle)")
    System_Ext(extAI, "External AI Providers", "Anthropic / OpenAI APIs (optional, opt-in, redacted inputs only)")
    System_Ext(localAI, "Local / Self-Hosted AI", "Ollama or OpenAI-compatible inference server (air-gapped capable)")
    System_Ext(notifyExt, "Notification & Ticketing Systems", "SMTP/Email, Webhooks, Slack, Teams; Jira/GitHub Issues (later phase)")
    System_Ext(cloudExt, "Cloud Providers (Future Phase)", "AWS, Azure, GCP read-only asset inventory APIs")
    System_Ext(idpExt, "Enterprise IdP (Future Phase)", "OIDC / SAML 2.0 Identity Providers")

    Rel(orgOwnerAdmin, vultrix, "Configures scope, RBAC, scans, alerts", "HTTPS")
    Rel(analystDev, vultrix, "Runs scans, triages & remediates findings", "HTTPS")
    Rel(viewer, vultrix, "Views posture & reports", "HTTPS")
    Rel(saasOp, vultrix, "Manages platform ops & kill switch", "HTTPS")
    Rel(cicd, vultrix, "Triggers scans & reads findings", "REST / HTTPS")

    Rel(vultrix, targets, "Verifies ownership (DNS TXT / HTTP) & runs sandboxed detection", "DNS / TCP / TLS / HTTP")
    Rel(vultrix, cveFeeds, "Ingests CVEs, KEV, EPSS, OSV, CWE into local mirror", "HTTPS / Bundle")
    Rel(vultrix, extAI, "Requests async redacted explanations & summaries", "HTTPS (Opt-in)")
    Rel(vultrix, localAI, "Requests async enrichment locally", "HTTP/HTTPS")
    Rel(vultrix, notifyExt, "Sends diff alerts & scheduled reports", "SMTP / HTTPS")
    Rel(vultrix, cloudExt, "Reads asset inventory (later phase)", "HTTPS (Read-only)")
    Rel(idpExt, vultrix, "Authenticates SSO users (later phase)", "OIDC / SAML")
```

---

## Core User Journeys

### 1. Domain Verification & Authorized Discovery (Org Owner / Security Admin)
1. User registers an organization and adds a root domain (`example.com`).
2. VULTRIX generates a single-org cryptographic verification token (`vultrix-verify=...`) and presents DNS TXT and HTTP `/.well-known/vultrix-verify.txt` instructions.
3. User publishes the record; VULTRIX verifies ownership and transitions the root domain to `verified`, scheduling periodic re-verification.
4. User launches a passive/standard discovery profile; the scheduler validates scope against `verified` roots before dispatching sandboxed adapters (`subfinder`, `amass`, `httpx`, `katana`).
5. Discovered records enter the asset normalization engine as `candidate`, undergo DNS/reachability/wildcard/CDN checks, and promote to `confirmed` before vulnerability scanning is allowed.

### 2. Detection, Correlation & Explainable Prioritization (Security Analyst / Developer)
1. Security Analyst configures a detection scan over `confirmed` assets (`nmap` safe scripts, `nuclei` curated templates, built-in misconfiguration checks), reviewing exact tools and intrusiveness level in the scan wizard.
2. Sandboxed runners resolve and pin target IPs, validate non-RFC1918/non-metadata egress, execute tools, and stream raw outputs to tenant-prefixed S3/MinIO storage.
3. Enrichment workers parse raw outputs, fingerprint findings deterministically, deduplicate against prior scans, link service CPEs to the local CVE/KEV/EPSS mirror, and compute an explainable 0–100 risk score.
4. Developer views prioritized findings, optionally reads AI-generated plain-language remediation guidance (redacted & clearly labeled AI-generated), fixes the root cause, and sets status to `fixed`.
5. Rescan confirms absence of the issue and transitions the finding to `verified_fixed`.

---

## External Systems & Integration Contracts

| External System | Direction | Purpose | Failure / Air-Gapped Degradation |
|---|---|---|---|
| **Authorized Target Assets** | Outbound | Ownership verification, passive/active discovery, safe vulnerability detection | Targets failing verification or out-of-scope redirects are rejected immediately |
| **NVD / KEV / EPSS / OSV / CWE** | Inbound | Populate local CVE intelligence mirror | System operates against last-synced local mirror or signed offline bundle |
| **Anthropic / OpenAI** | Outbound | Optional async plain-language explanations, tailored remediation, exec summary, FP triage hints | Disabled by default; scanning and risk scoring operate 100% normally without AI |
| **Local AI (Ollama / OpenAI-compat)** | Outbound | Air-gapped or private-VPC AI enrichment | Same graceful degradation when unreachable |
| **SMTP / Webhook / Slack / Teams** | Outbound | Diff-based alerts and scheduled report notifications | Failed deliveries retry with exponential backoff and record failure telemetry |

---

## Related Documentation
- [C4 Container Architecture](c4-container.md)
- [Data Model & Multi-Tenant ERD](data-model.md)
- [STRIDE Threat Model](../security/stride-threat-model.md)
