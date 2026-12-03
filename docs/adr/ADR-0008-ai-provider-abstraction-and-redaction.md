# ADR-0008: AI Provider Abstraction, Redaction & Async Enrichment

## Status
Accepted

## Context
VULTRIX offers optional AI-assisted intelligence (plain-language explanations, tech-tailored remediation, executive summaries, false-positive triage suggestions) while strictly forbidding AI in the detection path and requiring redaction of sensitive customer hostnames, IPs, secrets, and evidence before calling external providers.

## Decision Drivers
- Support Anthropic, OpenAI, and local OpenAI-compatible servers (e.g., Ollama) for air-gapped self-hosting.
- Guarantee zero leakage of target hostnames, internal/public IPs, credentials, or raw payloads to external AI APIs.
- Prevent prompt injection from untrusted scanner evidence from altering finding status or executing actions.

## Considered Options
1. **Direct Inline LLM Calls from API Handlers with Raw Evidence:**
   - *Cons:* Blocks HTTP responses, fails when AI is offline, leaks sensitive customer evidence, risks prompt injection.
2. **Async Dramatiq AI Worker + Pluggable Provider + Deterministic Redactor + Strict JSON Schema Output (Recommended):**
   - *Pros:* Completely decoupled from scanning/scoring, redacts before egress, validates output schema, caches by finding fingerprint.

## Decision
Implement an **asynchronous AI enrichment module** behind an `AIProvider` abstraction (`anthropic`, `openai`, `openai_compatible`), gated by **org-level opt-in**, **mandatory pre-flight redaction**, **versioned prompt templates**, **JSON Schema output validation**, and **fingerprint-based caching**.

**Recommendation rationale:** Running AI strictly asynchronously behind deterministic redaction and strict JSON schema validation keeps scanning reliable, protects customer secrets, and prevents untrusted target content from triggering autonomous state changes.

## Security Guardrails
- **Redaction Engine (before external egress):** Replaces org domain names (`[REDACTED_DOMAIN_1]`), IPv4/IPv6 addresses (`[REDACTED_IP_1]`), JWTs/API keys/cookies/auth headers (`[REDACTED_SECRET]`), email addresses, and raw evidence excerpts beyond sanitized structural summaries; stores `input_redaction_summary_json` for auditability.
- **Read-Only Advisory Output:** AI output is labeled `"ai_generated": true` everywhere in API/UI/reports. AI suggestions NEVER modify finding status (`false_positive`, `accepted_risk`, etc.)—a human user must act explicitly.
- **Prompt Injection Defense:** Evidence fields are wrapped as untrusted data blocks with explicit system instructions and validated strictly against a typed Pydantic/JSON Schema (rejecting unexpected fields or Markdown link/script injection).
