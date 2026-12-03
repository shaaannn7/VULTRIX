# ADR-0004: Sandboxed Scanner Execution & DNS Rebinding Defense

## Status
Accepted

## Context
VULTRIX runs external Go/C scanner binaries (`subfinder`, `amass`, `httpx`, `nmap`, `katana`, `nuclei`) against external, potentially adversarial targets. Hostile targets can serve malformed responses, trigger parser/scanner memory bugs, perform HTTP 30x redirects to internal metadata endpoints, or mount Time-of-Check-to-Time-of-Use (TOCTOU) DNS rebinding attacks.

## Decision Drivers
- Treat all scanner binaries and target outputs as untrusted.
- Strictly block loopback, RFC1918, link-local, CGNAT, and cloud metadata (`169.254.169.254`) targets unless a self-hosted administrator explicitly enables internal scanning.
- Defeat DNS rebinding between scope validation and actual packet/HTTP transmission.
- Support hard scan cancellation that immediately terminates running scanner containers.

## Considered Options
1. **Run scanner binaries directly inside the Dramatiq worker container:**
   - *Pros:* Zero container-launch overhead.
   - *Cons:* Compromised scanner binary gains access to Postgres/Redis/S3 credentials, KMS secrets, and other tenants' memory. Unacceptable security risk.
2. **Ephemeral per-job sandboxed containers + IP pinning + L3/L4 egress filter (Recommended):**
   - *Pros:* Complete process, filesystem, capability, network, and credential isolation per scan job.

## Decision
Execute every external scanner tool inside an **ephemeral, single-purpose container** (`Docker` container via restricted socket proxy in Compose; `Kubernetes Job` in Helm) routed through a **validating egress/DNS guard**.

**Recommendation rationale:** Ephemeral unprivileged containers with pinned IPs and L3/L4 egress filtering prevent both compromised scanner binaries from accessing platform secrets and hostile DNS records from pivoting into internal or cloud metadata networks.

## Mandatory Sandbox Controls
1. **Container Hardening:**
   - Non-root user (`65532:65532`), `--read-only` root filesystem, tiny `noexec,nosuid,nodev` `tmpfs` `/tmp`, `--cap-drop=ALL`, `--security-opt=no-new-privileges:true`.
   - Resource cgroups: CPU quota, RAM limit, PIDs limit (`--pids-limit=64`), hard wall-clock timeout, bounded stdout/output file byte caps.
   - Zero platform credentials/env vars mounted; only target input file/flags and scratch output path.
2. **Pre-Flight Verification & DNS Rebinding Defense:**
   - Scheduler validates target domain belongs to a `verified` `root_domain` and target asset is `confirmed`.
   - Worker resolves DNS via trusted resolver immediately prior to container launch, rejecting any response resolving to blocked CIDRs (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `100.64.0.0/10`, `::1/128`, `fe80::/10`, `fc00::/7`, multicast/unspecified) unless `ALLOW_INTERNAL_SCANNING=true` (self-hosted admin override) AND org policy permits internal scope.
   - Resolved IPs are recorded in `scan_runs.pinned_ips_json` and pinned into the sandbox (e.g., `nmap` targets the pinned IP directly; HTTP tools receive `-resolve` / deterministic host mapping + restricted validating forward proxy).
   - Egress firewall / `egressProxy` enforces the same CIDR blocklist at L3/L4 on every packet/CONNECT/redirect hop, defeating TTL=0 DNS rebinding and HTTP 30x SSRF redirects.
3. **Hard Cancellation:**
   - Runner records `container_id` / `k8s_job_name` in `scan_jobs` before execution; cancellation sends `SIGKILL` (`docker kill` / K8s pod delete), marks the job `cancelled`, and preserves already-ingested partial outputs from earlier completed jobs in the run.

## Consequences
- **Positive:** Strong containment of scanner vulnerabilities, zero credential exposure inside scan jobs, deterministic protection against SSRF and DNS rebinding.
- **Negative:** Slight container startup latency (~150–400 ms per job) and extra Compose/Helm operational config for the Docker socket proxy / K8s `NetworkPolicy`.
- **Mitigation:** Batch targets per scan job chunk (e.g., up to 250 hosts/URLs per container invocation) to amortize container startup while keeping blast radius bounded.
