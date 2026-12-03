# STRIDE Threat Model: Platform & Scan Engine

This document presents the dual STRIDE threat analysis for (A) the **VULTRIX Control Plane / Multi-Tenant Platform** and (B) the **Sandboxed Scan Engine**, mapped to concrete engineering mitigations and automated verification tests aligned with OWASP ASVS Level 2.

---

## Trust Boundaries

```mermaid
flowchart LR
    subgraph TB1["TB1: Untrusted Clients"]
        Browser["Browser / SPA"]
        APIClient["CI/CD API Key Client"]
    end

    subgraph TB2["TB2: Control Plane (Trusted Internal)"]
        API["FastAPI Modular Monolith"]
        Scheduler["Advisory-Locked Scheduler"]
        Enrich["Enrichment / Intel / Delivery Workers"]
        AIW["AI Enrichment Worker"]
        PG["PostgreSQL 16 (FORCE RLS)"]
        Redis["Redis 7"]
        S3["MinIO / S3 (org-prefixed)"]
        KMS["KMS / Envelope KEK"]
    end

    subgraph TB3["TB3: Untrusted Execution Zone"]
        ScanWorker["Scan Supervisor Worker"]
        Sandbox["Ephemeral Scanner Container (Non-root, RO)"]
        Egress["Validating DNS & L3/L4 Egress Guard"]
    end

    subgraph TB4["TB4: External Networks"]
        Targets["Authorized Targets / Hostile Responses"]
        ExtAI["External AI Providers"]
        Webhooks["Customer Webhooks / Slack / Teams"]
    end

    Browser -->|HTTPS + JWT| API
    APIClient -->|HTTPS + API Key| API
    API -->|SET LOCAL org_id| PG
    API --> Redis
    API --> S3
    API --> KMS
    Scheduler --> PG
    Scheduler --> Redis
    ScanWorker -->|Docker/K8s API| Sandbox
    ScanWorker -->|Unparsed bytes| S3
    Enrich -->|Streamed parse| S3
    Sandbox -->|All egress| Egress
    Egress -->|Pinned public IP| Targets
    AIW -->|Redacted JSON only| ExtAI
    Enrich --> PG
    API -.->|Delivery job| Webhooks
```

---

## Part A: VULTRIX Platform Threat Model

| ID | Category | Target | Threat Scenario | Risk | Concrete Mitigation | Verification Test |
|---|---|---|---|---|---|---|
| **P-S1** | **Spoofing** | Auth / Sessions | Credential stuffing, MFA bypass, or stolen refresh token replay across user accounts. | High | Argon2id hashing; progressive IP + account lockout; 15m JWT access tokens; rotating opaque refresh tokens with family reuse detection (immediate family revocation); TOTP MFA recovery codes hashed. | `tests/security/test_auth_security.py`: brute-force throttling, refresh replay revokes whole family. |
| **P-S2** | **Spoofing** | API Keys | Attacker forges or uses leaked/revoked API key to impersonate an org or escalate beyond key scope. | High | CSPRNG `vlt_live_<prefix>_<secret>`, SHA-256 hash stored, constant-time compare, explicit `org_id` + `expires_at` + `revoked_at` checks, permissions intersected with role. | `tests/security/test_api_keys.py`: expired, revoked, wrong-org, and over-scoped requests return `401/403`. |
| **P-T1** | **Tampering** | Multi-Tenant DB | Broken query or connection-pool state leak modifies another organization's assets, findings, or settings. | Critical | `FORCE ROW LEVEL SECURITY` on all tenant tables; `vultrix_app` has `NOBYPASSRLS`; `SET LOCAL app.current_org_id` per transaction; path `org_id` cross-checked with membership. | `tests/security/test_rls_isolation.py`: cross-tenant API & raw SQL `UPDATE`/`DELETE` fail closed with 0 rows. |
| **P-T2** | **Tampering** | Findings / AI | Untrusted target response triggers prompt injection in AI enrichment to flip finding status to `false_positive`. | High | AI runs async on redacted summaries inside untrusted-data delimiters; output validated by JSON Schema; AI module has **zero write path** to `findings.status`; human action required. | `tests/unit/test_ai_guardrails.py`: prompt injection fixture cannot pass schema or mutate finding status. |
| **P-R1** | **Repudiation** | Audit Logs | Compromised admin or developer deletes/alters `audit_logs` to hide intrusive scan launch or accepted-risk sign-off. | High | `vultrix_app` granted `INSERT, SELECT` only on `audit_logs`; PostgreSQL `BEFORE UPDATE OR DELETE` trigger unconditionally raises exception. | `tests/security/test_audit_immutability.py`: `UPDATE`/`DELETE` on `audit_logs` raises DB error. |
| **P-I1** | **Info Disclosure** | Cross-Tenant Cache / S3 | Redis key collision or predictable S3 presigned/artifact path leaks raw scan outputs or reports across tenants. | Critical | Mandatory `org:{org_id}:...` Redis key prefix helper; S3 keys prefixed `orgs/{org_id}/...`; API streams/authorizes downloads after verifying `org_id` ownership; SSE-KMS at rest. | `tests/security/test_storage_cache_isolation.py`: Org B cannot fetch Org A artifact key or cached posture. |
| **P-I2** | **Info Disclosure** | AI Egress | Sending finding details to OpenAI/Anthropic leaks internal hostnames, IPs, JWTs, API keys, or session cookies. | High | Org opt-in disabled by default; deterministic pre-flight redactor strips domains, IPs, emails, tokens, and raw payloads before egress; `redaction_summary_json` persisted. | `tests/unit/test_ai_redactor.py`: adversarial inputs with domains/IPs/Bearer tokens/AWS keys redacted 100%. |
| **P-I3** | **Info Disclosure** | Encrypted Secrets | DB backup leak exposes TOTP seeds, Slack webhooks, or AI provider API keys. | High | AES-256-GCM envelope encryption (`core/crypto.py`) with per-record DEK + AAD binding `(org_id, table, id)`; KEK managed by KMS/Vault; `SecretStr` prevents logging. | `tests/unit/test_envelope_crypto.py`: AAD mismatch fails decryption; log capture contains zero secrets. |
| **P-D1** | **Denial of Service** | API / Reports | Heavy report generation or unpaginated `/findings` query exhausts API worker memory/CPU across tenants. | Medium | Cursor-only pagination (`max 200`); async Dramatiq `delivery` pool for PDF/HTML rendering; per-org & per-IP Redis rate limits; global and org kill switches. | `tests/integration/test_rate_limits.py`: burst exceeds threshold -> `429 Retry-After`. |
| **P-E1** | **Elevation of Privilege** | RBAC / SaaS Admin | `Developer` approves `accepted_risk` or launches intrusive scan; or SaaS `Super Admin` reads customer vulnerability data. | Critical | Deny-by-default RBAC decorator per route; `super_admin` has no `organization_memberships` and no RLS bypass; intrusive scans check role + `intrusive_opt_in=true`. | `tests/security/test_rbac_matrix.py`: exhaustive `role × endpoint` matrix test suite. |
| **P-E2** | **Elevation of Privilege** | Webhooks / Reports | Malicious webhook URL targets `http://169.254.169.254` or internal Redis; or HTML/PDF report renders stored XSS from target `<title>`. | High | Webhook client resolves DNS, blocks private/link-local/metadata CIDRs, disables redirects; HTML/PDF templates strictly escape all untrusted fields (Jinja autoescape + CSP + sandboxed renderer). | `tests/security/test_webhook_ssrf.py` & `test_report_xss.py`. |

---

## Part B: Sandboxed Scan Engine Threat Model

| ID | Category | Target | Threat Scenario | Risk | Concrete Mitigation | Verification Test |
|---|---|---|---|---|---|---|
| **S-S1** | **Spoofing** | Ownership Verification | Attacker registers `victim.com` in their org and tricks verifier via dangling DNS or spoofed header into marking domain `verified`. | Critical | Verification requires fresh cryptographic `vultrix-verify=<token>` served over authoritative DNS TXT or exact root `/.well-known/vultrix-verify.txt` without following cross-domain redirects; periodic re-verification revokes stale ownership. | `tests/integration/test_domain_verification.py`: cross-domain redirect & mismatched tokens fail verification. |
| **S-T1** | **Tampering** | Scanner CLI Execution | Maliciously crafted domain/URL/param injects shell metacharacters or dangerous flags (e.g. `nmap -iL`, `--script exploit`) into scanner subprocess. | Critical | Strict RFC validation on domains/IPs/ports; `build_command()` passes `argv` array directly (`shell=False`) with `--` end-of-options separator and allowlisted flags; targets written to read-only file, never interpolated in shell. | `tests/unit/test_adapter_command_injection.py`: shell/flag injection payloads rejected in `validate_scope`. |
| **S-T2** | **Tampering** | DNS Rebinding (TOCTOU) | Target DNS resolves to public IP during scheduling, then flips TTL=0 to `127.0.0.1` or `169.254.169.254` when `httpx`/`nuclei`/`nmap` connects. | Critical | Pre-flight resolution pins IPs in `scan_runs.pinned_ips_json`; scanner runs with resolved IP injection (`nmap <ip>`, `-resolve` / deterministic host map); `egressProxy` / netns firewall drops loopback, RFC1918, link-local, metadata CIDRs at L3/L4 regardless of DNS. | `tests/security/test_dns_rebinding_ssrf.py`: mocked DNS flipping to `127.0.0.1` / `169.254.169.254` is blocked before packet send. |
| **S-R1** | **Repudiation** | Scan Provenance | Dispute over who launched an intrusive scan or what target/tool configuration ran at time T. | High | `scan_runs` records immutable `target_snapshot_json`, `pinned_ips_json`, `intrusive_justification`, `profile_id`, initiator identity; `scan_jobs` pins exact image digest + `raw_artifact_sha256`; `audit_logs` records launch and cancellation. | `tests/integration/test_scan_audit_trail.py`. |
| **S-I1** | **Info Disclosure** | Container Escape / Secrets | Vulnerability in C/Go scanner binary (`nmap`, `nuclei`, `katana`) achieves RCE inside scanner container and attempts to read DB creds, Docker socket, or cloud metadata. | Critical | Ephemeral container runs with `--read-only`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, UID `65532`, zero env secrets/DB/S3/Docker mounts; egress proxy blocks `169.254.169.254`; Docker socket proxy never exposed to scan netns. | `tests/security/test_sandbox_hardening.py`: inspect container spec asserts non-root, RO rootfs, no caps, no secrets, blocked metadata IP. |
| **S-D1** | **Denial of Service** | Hostile Target Responses | Target serves 10 GB HTTP body, gzip bomb, infinite redirect loop, or 500k synthetic links to crash `katana`/`httpx` or fill disk/enrichment memory. | High | Container cgroups (`--memory`, `--cpus`, `--pids-limit`, wall timeout); bounded `tmpfs` `/tmp`; tool-level max response size, max crawl depth/URLs, max redirects; enrichment parser reads streamed records with hard byte/line limits. | `tests/parsers/test_parser_dos_limits.py` & `tests/integration/test_sandbox_timeout.py`. |
| **S-D2** | **Denial of Service** | Wildcard DNS / Scope Flood | Target wildcard DNS (`*.victim.example`) generates millions of fake assets, exhausting DB/detection queues. | Medium | Asset normalization engine runs 3 randomized canary subdomain probes per zone; wildcard hits flagged `is_wildcard_dns=true` and capped/held in `candidate` state away from active detection; per-org concurrency & target rate limits enforced in Redis. | `tests/unit/test_wildcard_detection.py`. |
| **S-E1** | **Elevation of Privilege** | Scope Expansion / Redirects | In-scope target responds with `302 Found -> https://out-of-scope.org/admin` or CNAME to third-party SaaS, causing scanner to attack unauthorized third parties. | Critical | HTTP scanners configured with strict host-scope filters (`-fs fqdn` / custom redirect validator); cross-domain redirects to unverified roots are never followed; enrichment discards any record failing `root_domains` scope check. | `tests/security/test_scope_escape.py`: HTTP 302 and out-of-scope CNAME fixtures never scanned or promoted. |
| **S-E2** | **Elevation of Privilege** | Cancellation / Revocation Race | Admin revokes root domain or cancels scan while containers are queued or actively scanning. | High | Worker re-validates `root_domains.status == 'verified'` and kill switches right before container start; cancel API sets Redis flag + dispatches `docker kill`/K8s pod delete via recorded `container_id`, preserving completed partial results only. | `tests/integration/test_scan_cancel_and_revocation.py`. |
