# ADR-0005: Scanner Adapter Contract, Normalization & Fingerprinting

## Status
Accepted

## Context
VULTRIX integrates six distinct external tools (`subfinder`, `amass`, `httpx`, `nmap`, `katana`, `nuclei`) plus built-in safe misconfiguration checks. Raw tool formats differ widely and tools occasionally emit noisy, wildcard-poisoned, or out-of-scope results.

## Decision Drivers
- Treat all scanner tools as replaceable adapters behind one contract.
- Pin exact tool versions and curated template revisions for deterministic, reproducible scans.
- Never trust raw tool output as confirmed inventory without independent normalization and verification.
- Deduplicate findings reliably across repeated scans and overlapping tools.

## Considered Options
1. **Tool-specific orchestration pipelines storing tool-native schemas directly in findings/assets:**
   - *Cons:* Tightly couples UI/scoring to Nmap/Nuclei quirks; creates duplicate findings and wildcard asset bloat.
2. **Uniform 5-stage `ScannerAdapter` contract + independent Asset Normalization Engine + deterministic SHA-256 Fingerprinting (Recommended):**
   - *Pros:* Clean parser isolation, fixture-testable parsers, reproducible raw evidence references, stable deduplication.

## Decision
Enforce a unified **`ScannerAdapter` protocol** (`validate_scope` -> `build_command` -> `run` -> `parse` -> normalized DTOs), an independent **Asset Normalization Engine**, and a **SHA-256 Finding Fingerprint** specification.

**Recommendation rationale:** Separating raw tool parsing from asset verification and finding correlation prevents wildcard DNS noise, eliminates cross-tool duplicates, and lets any scanner be upgraded or replaced without touching downstream modules.

## Specification Highlights
- **Adapter Contract:**
  1. `validate_scope(targets, verified_roots, policy)` — rejects out-of-scope or blocked targets before command assembly.
  2. `build_command(pinned_targets, profile)` — builds argv list (never `shell=True`) with strict rate limits, depth limits, safe Nmap scripts (`default,safe,-exploit,-dos,-brute`), and curated Nuclei tags (`cve,misconfig,exposure,tech,ssl,dns`, excluding `dos,fuzz,intrusive,bruteforce` unless explicit intrusive opt-in).
  3. `run(sandbox_runner)` — launches pinned container image (`@sha256` digest pinned in `scanner_registry`), streams raw output to MinIO/S3, records SHA-256.
  4. `parse(raw_stream)` — pure, memory-bounded parser producing typed `NormalizedAssetRecord` / `NormalizedServiceRecord` / `NormalizedFindingRecord` with byte/line offset references into raw artifact.
- **Asset Lifecycle:** Raw discovered entries enter as `candidate`. Independent verification probes (trusted DNS resolution, wildcard DNS detection via randomized probe subdomains, CDN/shared-hosting classification, TCP/HTTP reachability, verified-root scope match) promote valid assets to `confirmed`, unseen assets to `stale`, and expired/removed assets to `retired`. Only `confirmed` assets enter detection scans and risk scoring.
- **Finding Fingerprint:** `sha256(org_id | canonical_asset_identity | normalized_check_or_cve_key | normalized_port | normalized_path | normalized_param)`.
