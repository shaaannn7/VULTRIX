# ADR-0003: Dramatiq Broker & Postgres-Locked Scheduler

## Status
Accepted

## Context
VULTRIX requires asynchronous execution across distinct worker pools (discovery, detection, enrichment, CVE sync, AI enrichment, reporting/notifications) with idempotency, retries, partial-result preservation, and hard scan cancellation. The default stack specifies "Celery or Dramatiq with separate worker pools per scanner type."

## Decision Drivers
- Reliable task acknowledgment when workers are killed or restarted mid-scan.
- Clean compatibility with Python 3.12 async libraries (`asyncpg`, `httpx`) and subprocess/container orchestration without process-fork deadlocks.
- Dynamic per-org scheduled scans and air-gapped CVE mirror sync without brittle external schedule synchronization.

## Considered Options
1. **Celery + Redis + Celery Beat:**
   - *Pros:* Mature ecosystem, built-in Beat scheduler and workflow primitives.
   - *Cons:* Complex kombu/billiard prefork internals (notorious friction with `asyncio` loops and connection pools), unintuitive default late-ack/visibility-timeout pitfalls, Beat requires extra scheduler state store (`redbeat` or `django-celery-beat` equivalents).
2. **Dramatiq + Redis + Postgres Advisory-Locked Scheduler (Recommended):**
   - *Pros:* Lightweight, well-typed codebase, Redis `acks_late` reliability by default, thread/async-friendly worker execution, simple queue-per-pool routing (`-Q discovery`, `-Q detection`, etc.).
   - *Cons:* No built-in distributed cron scheduler; requires a small internal scheduler service.

## Decision
Use **Dramatiq** with Redis as the broker, paired with a dedicated **`vultrix-scheduler` daemon** coordinated via PostgreSQL advisory locks (`pg_try_advisory_lock`).

**Recommendation rationale:** Dramatiq avoids Celery's prefork/kombu complexity and enforces reliable at-least-once task acknowledgment out of the box, while a Postgres-locked scheduler cleanly drives dynamic org schedules within the same ACID database.

## Consequences
- **Positive:** Deterministic queue routing per pool, minimal memory footprint, zero out-of-sync Beat schedule state because schedules live natively in Postgres `scan_schedules`.
- **Negative:** Multi-step scan pipelines (`discovery -> enrichment -> detection -> enrichment -> ai`) must be orchestrated explicitly in `scanning`/`findings` domain state machines rather than Celery canvas chords.
- **Mitigation:** Explicit DB-backed `scan_runs` + `scan_jobs` state machine tracks per-stage completion, enables safe resumability, and preserves partial results on cancellation or worker loss.
