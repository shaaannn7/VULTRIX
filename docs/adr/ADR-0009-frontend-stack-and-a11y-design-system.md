# ADR-0009: Frontend Stack & Accessible Design System

## Status
Accepted

## Context
VULTRIX requires a commercial, enterprise-grade web UI covering onboarding domain verification, risk posture dashboards, high-volume asset inventories and findings tables (10k+ assets, 1M+ findings across orgs), scan configuration wizards, dark mode, responsive layouts, and WCAG 2.1 AA compliance.

## Decision Drivers
- Accessible keyboard navigation, screen-reader semantics, and contrast compliance (WCAG 2.1 AA).
- Type-safe contract synchronization with the FastAPI OpenAPI 3.1 schema.
- Clean dark mode and high-density security analyst tables without heavy bundle bloat.

## Considered Options
1. **Material UI / Ant Design:**
   - *Pros:* Pre-built data grids.
   - *Cons:* Heavy runtime CSS-in-JS overhead, rigid styling, harder to customize for crisp Tailwind dark-mode security aesthetics.
2. **React + TypeScript + Vite + Tailwind CSS + Radix UI Primitives (shadcn-style owned components) + TanStack Table/Query (Recommended):**
   - *Pros:* Built-in WAI-ARIA compliance via Radix UI, full ownership of component code, first-class Tailwind dark mode, headless TanStack Table for server-side cursor pagination & bulk triage actions.

## Decision
Use **React + TypeScript + Vite**, **Tailwind CSS**, **Radix UI primitives** (owned local component library under `frontend/src/components/ui/`), **TanStack Query** for server state, **TanStack Table** for virtualized/server-paginated tables, and **OpenAPI-TypeScript** client generation.

**Recommendation rationale:** Radix UI + Tailwind + TanStack gives full styling control and dark-mode polish while enforcing WAI-ARIA accessibility and handling enterprise-scale server-paginated security tables cleanly.

## Consequences
- **Positive:** Zero CSS-in-JS runtime overhead, deterministic WCAG 2.1 AA focus/dialog/menu behavior, automated OpenAPI type sync.
- **Negative:** Requires building and maintaining our own styled primitive wrappers.
- **Verification:** CI runs Playwright + `@axe-core/playwright` automated accessibility assertions on critical pages in both light and dark modes.
