# ADR-0001: Modular Monolith API with Separate Worker Pools

## Status
Accepted

## Context
VULTRIX encompasses nine distinct functional domains (`identity`, `organizations`, `assets`, `scanning`, `findings`, `intelligence`, `reporting`, `ai`, `notifications`) plus compute-intensive and untrusted-input scanning workloads. Both Cloud SaaS and Self-Hosted Enterprise must deploy cleanly from a single codebase without premature distributed systems overhead.

## Decision Drivers
- Support single-node Docker Compose self-hosting as smoothly as multi-node Kubernetes SaaS.
- Enforce strict internal boundaries so heavy modules (e.g., `scanning`, `ai`, `reporting`) can be extracted into standalone services later without rewriting domain logic.
- Isolate untrusted scanner execution and long-running enrichment from synchronous HTTP API threads.

## Considered Options
1. **Microservices from Phase 1:** Separate deployable services and databases per domain.
   - *Pros:* Physical deployment isolation from day one.
   - *Cons:* Severe operational complexity for self-hosted Compose users, distributed transactions, schema duplication, high latency across local hops.
2. **Unstructured Monolith:** Single app package with direct cross-table SQL joins and inline background tasks.
   - *Pros:* Fast initial wiring.
   - *Cons:* Rapid coupling ("big ball of mud"), impossible to extract services later, scanner workloads starve HTTP handlers.
3. **Modular Monolith API + Separate Specialized Worker Pools (Recommended):** One FastAPI deployable enforcing strict module boundaries via `import-linter`, paired with separate Dramatiq worker processes per workload class.

## Decision
Adopt a **Modular Monolith API + Separate Worker Pools**.

**Recommendation rationale:** A modular monolith delivers clean service-extractable boundaries and unified ACID tenancy transactions without forcing distributed service mesh complexity onto self-hosted installations.

## Consequences
- **Positive:** Single database migration stream (`alembic`), simple Compose onboarding, independent horizontal scaling of `discovery`, `detection`, `enrichment`, `intel_sync`, `ai`, and `delivery` worker pools.
- **Negative:** Requires discipline to forbid cross-module ORM imports.
- **Mitigation:** Automated `import-linter` contracts in CI enforce module facade boundaries (`__init__.py` exports + DTOs only).
