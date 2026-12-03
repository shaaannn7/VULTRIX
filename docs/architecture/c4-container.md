# C4 Container Level: System Deployment

## Architecture Style
VULTRIX is deployed as a **modular monolith API** paired with **specialized Dramatiq worker pools**, an **advisory-locked scheduler**, and **ephemeral sandboxed scanner containers**. Both Cloud SaaS and Self-Hosted Enterprise run from identical application artifacts configured via environment policy.

---

## Container Diagram

```mermaid
C4Container
    title Container Diagram — VULTRIX Platform

    Person(users, "VULTRIX Users", "Owners, Admins, Analysts, Developers, Viewers, SaaS Ops")
    System_Ext(cicd, "API Clients / CI", "Scoped API key consumers")

    System_Boundary(vultrix_boundary, "VULTRIX System") {
        Container(web, "Web Application", "React, TypeScript, Vite, Tailwind, Radix UI", "Single-page app served over HTTPS with WCAG 2.1 AA UI & dark mode")
        Container(api, "API Server (Modular Monolith)", "Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2", "REST OpenAPI endpoints, RBAC, scope gate, audit logging, SSE/polling status")
        Container(scheduler, "Scheduler Daemon", "Python 3.12 + Postgres Advisory Locks", "Evaluates scan schedules, domain re-verification, CVE mirror sync, accepted-risk expiry")

        Container(workerScan, "Discovery & Detection Workers", "Dramatiq Workers (discovery, detection queues)", "Resolves/pins target IPs, launches & supervises ephemeral scanner sandboxes, enforces kill switch & timeouts")
        Container(workerEnrich, "Enrichment & Intel Workers", "Dramatiq Workers (enrichment, intel_sync queues)", "Parses raw tool output, normalizes assets, fingerprints/dedups findings, scores risk, syncs CVE mirror")
        Container(workerAI, "AI Enrichment Worker", "Dramatiq Workers (ai queue)", "Redacts hostnames/IPs/secrets, calls configured AI provider, validates JSON schema, caches output")
        Container(workerDelivery, "Reporting & Notification Worker", "Dramatiq Workers (delivery queue)", "Renders PDF/HTML/CSV/JSON reports, dispatches email/webhook/Slack/Teams alerts")

        Container(sandbox, "Ephemeral Scanner Sandboxes", "Docker / Kubernetes Jobs (Non-root, Read-only rootfs)", "Pinned Subfinder, Amass, httpx, Nmap, Katana, Nuclei containers with dropped caps & egress filter")
        Container(egressProxy, "Scanner Egress & DNS Guard", "Validating DNS / L3-L4 Egress Filter", "Blocks loopback, RFC1918, link-local, 169.254.169.254 & unpinned DNS rebinding")

        ContainerDb(postgres, "Primary Database", "PostgreSQL 16 (with FORCE RLS)", "Tenant-isolated data via org_id RLS, immutable audit logs, local CVE/KEV/EPSS mirror")
        ContainerDb(redis, "Cache & Message Broker", "Redis 7", "Dramatiq queues, per-org/per-target rate limits, concurrency quotas, global kill switch flag")
        ContainerDb(objStore, "Artifact & Report Store", "S3-Compatible / MinIO", "Raw scanner outputs, evidence artifacts, offline intel bundles, generated reports (org-prefixed)")
        Container(otel, "Observability Collector", "OpenTelemetry / Prometheus / JSON Logs", "Aggregates traces, queue depths, scan latencies, and structured audit/app metrics")
    }

    System_Ext(targets, "Authorized Org Targets", "Verified domains, IPs, web services")
    System_Ext(cveFeeds, "CVE Intel Feeds", "NVD, KEV, EPSS, OSV, CWE")
    System_Ext(aiProviders, "AI Providers", "Anthropic, OpenAI, or Local Ollama")
    System_Ext(notifyExt, "Notification Endpoints", "SMTP, Webhooks, Slack, Teams")

    Rel(users, web, "Uses", "HTTPS")
    Rel(web, api, "Calls REST API", "JSON / HTTPS")
    Rel(cicd, api, "Calls REST API", "JSON / HTTPS + API Key")

    Rel(api, postgres, "Reads/writes with SET LOCAL org_id RLS", "asyncpg / TLS")
    Rel(api, redis, "Enqueues jobs, checks rate limits & kill switch", "RESP / TLS")
    Rel(api, objStore, "Reads reports & presigned/streamed raw evidence", "S3 API / HTTPS")

    Rel(scheduler, postgres, "Acquires advisory lock & reads due schedules", "SQL")
    Rel(scheduler, redis, "Dispatches scheduled jobs", "RESP")

    Rel(workerScan, redis, "Consumes discovery/detection jobs", "RESP")
    Rel(workerScan, postgres, "Re-checks verified scope, writes job state & pinned IPs", "SQL")
    Rel(workerScan, sandbox, "Creates, monitors, and kills ephemeral containers", "Docker API / K8s API")
    Rel(workerScan, objStore, "Uploads raw tool outputs", "S3 API")

    Rel(sandbox, egressProxy, "Routes all DNS/outbound traffic through", "DNS / TCP / HTTP")
    Rel(egressProxy, targets, "Forwards verified non-private target traffic", "TCP / TLS / HTTP")

    Rel(workerEnrich, redis, "Consumes enrichment/intel jobs & triggers follow-on events", "RESP")
    Rel(workerEnrich, objStore, "Reads raw outputs for deterministic parsing", "S3 API")
    Rel(workerEnrich, postgres, "Upserts normalized assets, findings, scores & CVE mirror", "SQL")
    Rel(workerEnrich, cveFeeds, "Fetches incremental CVE/KEV/EPSS/OSV/CWE updates", "HTTPS")

    Rel(workerAI, redis, "Consumes AI enrichment jobs", "RESP")
    Rel(workerAI, postgres, "Reads finding metadata & caches AI JSON outputs", "SQL")
    Rel(workerAI, aiProviders, "Sends redacted prompts", "HTTPS")

    Rel(workerDelivery, redis, "Consumes report/alert jobs", "RESP")
    Rel(workerDelivery, postgres, "Reads report datasets & logs delivery attempts", "SQL")
    Rel(workerDelivery, objStore, "Writes generated PDF/HTML/CSV/JSON reports", "S3 API")
    Rel(workerDelivery, notifyExt, "Delivers alerts & reports", "SMTP / HTTPS")

    Rel(api, otel, "Exports traces & metrics", "OTLP / Prometheus")
    Rel(workerScan, otel, "Exports job metrics", "OTLP / Prometheus")
```

---

## Container Specifications

### 1. Web Application (`web`)
- **Type:** Frontend SPA
- **Technology:** React 19 (or 18 LTS), TypeScript, Vite, Tailwind CSS, Radix UI primitives, TanStack Query, OpenAPI-generated client.
- **Deployment:** Static bundle served behind Nginx/Caddy in Docker Compose or Ingress/CDN in Kubernetes; strict CSP, no inline scripts.
- **Responsibilities:** Onboarding domain verification wizard, posture dashboard, asset inventory & change diff view, scan configuration wizard (displaying exact tools & intrusiveness level), findings triage with bulk actions & saved views, finding detail (evidence + timeline + labeled AI panel), reports, org/RBAC/API-key settings.

### 2. API Server (`api`)
- **Type:** Stateless Backend Service (Modular Monolith)
- **Technology:** Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2 (async), `argon2-cffi`, `pyotp`, `python-jose`/`PyJWT`.
- **Deployment:** Horizontally scalable Uvicorn/Gunicorn workers behind reverse proxy.
- **Interfaces:** REST JSON over HTTPS (`/api/v1/...`), OpenAPI 3.1 schema (`/api/v1/openapi.json`), Prometheus `/metrics`, health probes `/health/live` & `/health/ready`.
- **Responsibilities:** Auth & MFA, RBAC & scoped API key enforcement, RLS session binding (`SET LOCAL app.current_org_id`), verified-scope pre-validation, scan cancellation orchestration, append-only audit event writing.

### 3. Scheduler Daemon (`scheduler`)
- **Type:** Singleton-elected background coordinator (active/passive via Postgres advisory lock)
- **Technology:** Python 3.12
- **Responsibilities:**
  - Dispatches due `scan_schedules` after re-checking `root_domains.status == 'verified'` and global/org kill switches.
  - Queues periodic root-domain ownership re-verification checks.
  - Marks `confirmed` assets unseen beyond retention window as `stale`.
  - Expires `accepted_risk` findings back to `open` when `accepted_risk_expires_at` passes (with audit event).
  - Schedules CVE mirror sync runs (`intel_sync` queue).

### 4. Background Worker Pools (`workerScan`, `workerEnrich`, `workerAI`, `workerDelivery`)
- **Technology:** Dramatiq worker processes consuming isolated Redis queues (`discovery`, `detection`, `enrichment`, `intel_sync`, `ai`, `delivery`).
- **Scaling:** Independent horizontal scaling per pool (e.g., scale `discovery`/`detection` separately from `enrichment` or `ai`).
- **Fault Isolation:**
  - `workerScan` never parses untrusted raw output in the container-orchestration privileged path; it persists raw output to MinIO/S3 and enqueues an `enrichment` job.
  - `workerAI` failure or disabled state never blocks scanning, normalization, CVE matching, or scoring.

### 5. Ephemeral Scanner Sandboxes (`sandbox`) & Egress Guard (`egressProxy`)
- **Technology:** Dedicated single-purpose minimal Alpine/Distroless images with pinned binary versions (`subfinder`, `amass`, `httpx`, `nmap`, `katana`, `nuclei`).
- **Runtime Hardening:**
  - Non-root UID/GID (`65532:65532`), `--read-only` root filesystem, bounded `tmpfs` `/tmp` (`noexec,nosuid,nodev`), `--cap-drop=ALL`, `--security-opt=no-new-privileges:true`, strict `--pids-limit`, `--memory`, `--cpus`, wall-clock timeout.
  - No database, Redis, KMS, or S3 credentials mounted inside scanner containers; inputs passed via immutable config mount/stdin and outputs read from stdout/mounted scratch dir by supervisor.
  - Network routed exclusively through `egressProxy` / netns policy blocking loopback, RFC1918, link-local, CGNAT, and `169.254.169.254` unless self-hosted admin explicitly sets `ALLOW_INTERNAL_SCANNING=true` and org policy permits it.

### 6. Stateful Infrastructure (`postgres`, `redis`, `objStore`)
- **PostgreSQL 16:** Primary relational store + local CVE/KEV/EPSS/OSV/CWE mirror. Enforces `FORCE ROW LEVEL SECURITY` using non-superuser `vultrix_app` role; separate `vultrix_migrator` role for Alembic.
- **Redis 7:** Dramatiq broker, sliding-window API/scan rate limiters, per-org concurrency semaphores, cancellation flags, global kill switch cache.
- **S3 / MinIO:** Object storage partitioned strictly by `orgs/{org_id}/scans/{scan_run_id}/{job_id}/raw.bin.zst` and `orgs/{org_id}/reports/{report_id}.{ext}`, encrypted at rest (SSE-S3/KMS).

---

## Deployment Topologies

| Component | Local / Self-Hosted Compose (`infra/docker/`) | Cloud SaaS / Enterprise Kubernetes (`infra/helm/`) |
|---|---|---|
| **Reverse Proxy / TLS** | Caddy / Nginx container | Cloud Load Balancer + Ingress Controller (TLS 1.3) |
| **API & Workers** | Docker Compose services (multi-pool worker containers) | Kubernetes `Deployment`s with HPA on queue depth / CPU |
| **Scanner Sandboxes** | Ephemeral Docker containers via restricted Docker socket proxy (`tecnativa/docker-socket-proxy` allowlisting containers only) | Ephemeral Kubernetes `Job` pods in isolated `vultrix-sandbox` namespace with strict `NetworkPolicy` & PSA `restricted` profile |
| **Postgres / Redis / S3** | Managed Postgres 16, Redis 7, MinIO containers (named persistent volumes) | Cloud RDS Postgres, ElastiCache Redis, S3 with IAM/IRSA & KMS |
| **Secrets / KEK** | `.env` / local KMS key file (dev) or Vault integration | AWS KMS / GCP KMS / HashiCorp Vault envelope KEK |
