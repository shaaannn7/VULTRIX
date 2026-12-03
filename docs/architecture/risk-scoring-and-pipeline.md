# Normalization, Deduplication & Explainable Risk Scoring

This document defines the deterministic data pipelines (zero AI dependency) implemented across `assets`, `scanning`, `intelligence`, and `findings`.

---

## 1. Scanner Pipeline Stages

```text
raw tool output (S3/MinIO)
   │
   ▼ [1. parse] Pure, bounded fixture-tested parser per adapter
typed raw records
   │
   ▼ [2. normalize] Canonical formatting + independent asset verification
canonical assets & services (candidate -> confirmed)
   │
   ▼ [3. correlate & deduplicate] SHA-256 fingerprint merge across tools/scans
unique findings + occurrences + lifecycle status tracking
   │
   ▼ [4. enrich] Local CPE -> CVE / KEV / EPSS / CWE join
enriched findings
   │
   ▼ [5. score] Deterministic weighted 0-100 scorer + per-factor JSON breakdown
prioritized findings -> (optional async redacted AI enrichment)
```

---

## 2. Independent Asset Normalization Engine (`assets`)

Tools frequently emit unverified DNS entries, wildcard DNS hallucinations (`*.example.com`), or transient CDN IPs. No tool output is trusted directly:

1. **Canonicalization:**
   - Domains/subdomains: lowercased, Punycode/IDNA normalized, trailing dots stripped, validated RFC 1035 syntax.
   - IPs: normalized IPv4 / canonical compressed IPv6 (`ipaddress` stdlib).
   - URLs: scheme + lowercased host + default port stripped (`:80`/`:443`) + normalized path + sorted query keys.
2. **Scope Guard:** Must match an active `verified` `root_domain` owned by `org_id` (exact match or valid subdomain suffix) or an explicitly verified IP/CIDR owned by the org. Out-of-scope CNAME targets or redirects are discarded and logged.
3. **Verification Probes:**
   - **Wildcard DNS check:** Query 3 random non-existent labels (`<csprng>.sub.example.com`). If resolved IP/response hash matches candidate, flag `is_wildcard_dns = true` and hold at `candidate` unless HTTP/TLS fingerprint differs distinctly.
   - **DNS & Reachability check:** Verify A/AAAA/CNAME resolution (excluding private/metadata CIDRs unless self-hosted internal scanning is enabled) and optional TCP/HTTP reachability.
   - **CDN / Shared-hosting awareness:** Tag `cdn_provider` via ASN/CNAME/header heuristics so shared CDN IPs are not mistakenly port-scanned as org-owned origin servers.
4. **Confidence Score (`0.00–1.00`) & State Machine:**
   - `candidate`: Newly observed, awaiting or failing independent verification (excluded from detection scans and risk scoring).
   - `confirmed`: Verified within scope and reachable/DNS-valid.
   - `stale`: Confirmed asset not observed in `N` consecutive discovery runs or past `stale_after_days`.
   - `retired`: Decommissioned manually or unseen past `retire_after_days`.

---

## 3. Finding Fingerprinting & Deduplication (`findings`)

Every normalized finding computes a stable SHA-256 fingerprint:

```text
fingerprint_input = join("|", [
    str(org_id),
    canonical_asset_type + ":" + canonical_asset_value,
    canonical_check_or_cve_key,     # e.g. "CVE-2024-1234" or "nuclei:http-missing-csp" or "misconfig:dmarc-none"
    str(normalized_port or 0),
    normalized_path or "/",
    normalized_param or ""
])
fingerprint_sha256 = sha256(fingerprint_input.encode("utf-8")).hexdigest()
```

- **Merge Semantics:**
  - On match against existing `(org_id, fingerprint_sha256)`: increment `occurrence_count`, update `last_seen_at`, append `finding_occurrences` row with reproducible `(raw_artifact_key, raw_artifact_offset)`.
  - If previously `fixed`: automatically reopen (`fixed -> open`) with a `finding_status_events` audit entry noting regression.
  - If previously `accepted_risk` (unexpired) or `false_positive`: preserve triage status, update `last_seen_at` and occurrence log, do not re-alert as new.
  - On targeted/full rescan of the same asset + check where finding is no longer present: if status was `fixed`, transition `fixed -> verified_fixed`.

---

## 4. Explainable Risk Score (`0–100`)

Computed deterministically in `intelligence` using per-org weights (`risk_weights_json`, defaulting below and constrained to sum to `1.00`):

| Factor | Default Weight | Normalized Sub-Score (`0.00 – 1.00`) |
|---|---|---|
| `severity_cvss` | `0.30` | `cvss_score / 10.0` (or severity fallback: `critical=0.95, high=0.75, medium=0.50, low=0.25, info=0.05`) |
| `exploitability` | `0.25` | `1.00` if `is_kev == true`, else `min(1.0, 0.20 + 0.80 * epss_score)` (or `0.15` if no CVE/EPSS) |
| `exposure` | `0.20` | `1.00` internet-exposed unauthenticated, `0.60` internet-exposed behind auth/WAF, `0.25` internal-only |
| `asset_criticality` | `0.15` | `critical=1.00, high=0.75, medium=0.50, low=0.25` |
| `confidence_age` | `0.10` | `0.7 * detection_confidence + 0.3 * min(age_days / 90.0, 1.0)` |

```python
raw_score = sum(weight[k] * factor[k] for k in factors)
risk_score = round(max(0.0, min(1.0, raw_score)) * 100)
```

Every finding persists `risk_breakdown_json`, storing each factor's raw value, normalized sub-score, org weight, and exact point contribution (`weight * sub_score * 100`) so the UI and PDF/HTML reports show a transparent mathematical explanation.
