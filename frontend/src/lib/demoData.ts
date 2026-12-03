import type { SeverityLevel } from "../components/ui/Primitives";

export interface DemoDomain {
  id: string;
  domain: string;
  verificationMethod: "DNS TXT" | "HTTP Token";
  verifiedAt: string;
  assetCount: number;
  status: "verified" | "pending";
}

export interface DemoAsset {
  id: string;
  host: string;
  domain: string;
  ip: string;
  ports: string;
  service: string;
  criticality: "Tier 1 · Core" | "Tier 2 · Standard" | "Tier 3 · Edge";
  lastSeen: string;
}

export interface DemoScan {
  id: string;
  target: string;
  profile: "Passive Discovery" | "TLS & Header Audit" | "CVE Banner Match";
  status: "completed" | "queued" | "paused";
  checksExecuted: number;
  findingsOpened: number;
  startedAt: string;
  duration: string;
}

export interface DemoFinding {
  id: string;
  title: string;
  asset: string;
  cveId?: string;
  severity: SeverityLevel;
  score: number;
  status: "open" | "triaged" | "remediating";
  summary: string;
  remediation: string;
  factors: Record<
    "severity_cvss" | "exploitability" | "exposure" | "asset_criticality" | "confidence_age",
    number
  >;
}

export interface DemoCveAdvisory {
  cveId: string;
  cvss: number;
  epss: string;
  kev: boolean;
  affectedService: string;
  matchedAssets: number;
  summary: string;
}

export interface DemoReport {
  id: string;
  title: string;
  format: "PDF Executive" | "JSON SARIF" | "CSV Inventory";
  generatedAt: string;
  scope: string;
}

export interface WalkthroughStep {
  step: number;
  title: string;
  route: string;
  narration: string;
  highlight: string;
}

export const DEMO_WORKSPACE_LABEL = "Northstar Financial Ops (Demo)";

export const DEMO_DOMAINS: DemoDomain[] = [
  {
    id: "dom-1",
    domain: "app.northstar-fin.example",
    verificationMethod: "DNS TXT",
    verifiedAt: "2 days ago",
    assetCount: 12,
    status: "verified",
  },
  {
    id: "dom-2",
    domain: "api.northstar-fin.example",
    verificationMethod: "DNS TXT",
    verifiedAt: "2 days ago",
    assetCount: 11,
    status: "verified",
  },
  {
    id: "dom-3",
    domain: "auth.northstar-fin.example",
    verificationMethod: "HTTP Token",
    verifiedAt: "18 hours ago",
    assetCount: 5,
    status: "verified",
  },
];

export const DEMO_ASSETS: DemoAsset[] = [
  {
    id: "ast-1",
    host: "gateway.api.northstar-fin.example",
    domain: "api.northstar-fin.example",
    ip: "198.51.100.24",
    ports: "443/tcp",
    service: "Envoy 1.28 / gRPC-Web Gateway",
    criticality: "Tier 1 · Core",
    lastSeen: "18 mins ago",
  },
  {
    id: "ast-2",
    host: "edge-runner.app.northstar-fin.example",
    domain: "app.northstar-fin.example",
    ip: "198.51.100.41",
    ports: "443/tcp, 8443/tcp",
    service: "nginx 1.25 / Container Portal",
    criticality: "Tier 1 · Core",
    lastSeen: "18 mins ago",
  },
  {
    id: "ast-3",
    host: "telemetry.api.northstar-fin.example",
    domain: "api.northstar-fin.example",
    ip: "198.51.100.53",
    ports: "9090/tcp",
    service: "Prometheus Exporter 2.49",
    criticality: "Tier 2 · Standard",
    lastSeen: "22 mins ago",
  },
  {
    id: "ast-4",
    host: "sso.auth.northstar-fin.example",
    domain: "auth.northstar-fin.example",
    ip: "203.0.113.14",
    ports: "443/tcp",
    service: "OpenID Connect Proxy",
    criticality: "Tier 1 · Core",
    lastSeen: "35 mins ago",
  },
  {
    id: "ast-5",
    host: "legacy-pay.app.northstar-fin.example",
    domain: "app.northstar-fin.example",
    ip: "203.0.113.88",
    ports: "443/tcp",
    service: "Apache 2.4.57 / Legacy Redirector",
    criticality: "Tier 3 · Edge",
    lastSeen: "1 hour ago",
  },
];

export const DEMO_FINDINGS: DemoFinding[] = [
  {
    id: "fnd-1",
    title: "Container Runtime Path Traversal Leakage on Edge Portal",
    asset: "edge-runner.app.northstar-fin.example",
    cveId: "CVE-2024-21626",
    severity: "critical",
    score: 92,
    status: "open",
    summary:
      "Public worker health endpoint leaks container fd metadata and matches vulnerable runc runtime build in banner verification.",
    remediation: "Upgrade runc runtime >= 1.1.12 and strip debug health headers at Envoy ingress.",
    factors: {
      severity_cvss: 96,
      exploitability: 92,
      exposure: 95,
      asset_criticality: 90,
      confidence_age: 80,
    },
  },
  {
    id: "fnd-2",
    title: "Wildcard CORS Origin Reflection With Credentials Enabled",
    asset: "gateway.api.northstar-fin.example",
    severity: "critical",
    score: 85,
    status: "triaged",
    summary:
      "Verified passive HTTP check observed `Access-Control-Allow-Credentials: true` paired with reflected origin headers on token exchange routes.",
    remediation: "Enforce strict origin allowlist in API gateway policy before upstream dispatch.",
    factors: {
      severity_cvss: 88,
      exploitability: 84,
      exposure: 90,
      asset_criticality: 85,
      confidence_age: 70,
    },
  },
  {
    id: "fnd-3",
    title: "HTTP/2 Rapid Reset Resource Exhaustion Exposure",
    asset: "gateway.api.northstar-fin.example",
    cveId: "CVE-2023-44487",
    severity: "high",
    score: 76,
    status: "remediating",
    summary:
      "Unthrottled HTTP/2 stream cancellation window identified during passive TLS/ALPN handshake profiling.",
    remediation: "Apply Envoy max concurrent reset thresholds and patch upstream HTTP/2 runtime.",
    factors: {
      severity_cvss: 78,
      exploitability: 82,
      exposure: 80,
      asset_criticality: 75,
      confidence_age: 60,
    },
  },
  {
    id: "fnd-4",
    title: "Unauthenticated Prometheus `/metrics` Scrape Endpoint",
    asset: "telemetry.api.northstar-fin.example",
    severity: "high",
    score: 68,
    status: "open",
    summary:
      "Internal service build tags and queue depths are externally reachable on TCP port 9090 without mTLS client verification.",
    remediation: "Restrict port 9090 to VPC internal peering and enforce mTLS scrape certificates.",
    factors: {
      severity_cvss: 70,
      exploitability: 60,
      exposure: 85,
      asset_criticality: 65,
      confidence_age: 60,
    },
  },
  {
    id: "fnd-5",
    title: "TLS 1.1 & CBC Cipher Suites Enabled on Legacy Redirector",
    asset: "legacy-pay.app.northstar-fin.example",
    severity: "medium",
    score: 52,
    status: "open",
    summary:
      "Passive TLS cipher enumeration confirmed deprecated protocol downgrade acceptance on public port 443.",
    remediation: "Disable TLS 1.0/1.1 and restrict cipher suites to TLS 1.2 AEAD & TLS 1.3.",
    factors: {
      severity_cvss: 55,
      exploitability: 42,
      exposure: 70,
      asset_criticality: 40,
      confidence_age: 55,
    },
  },
];

export const DEMO_SCANS: DemoScan[] = [
  {
    id: "scn-104",
    target: "*.northstar-fin.example (3 verified domains)",
    profile: "Passive Discovery",
    status: "completed",
    checksExecuted: 412,
    findingsOpened: 5,
    startedAt: "18 mins ago",
    duration: "4m 12s",
  },
  {
    id: "scn-103",
    target: "gateway.api.northstar-fin.example",
    profile: "TLS & Header Audit",
    status: "completed",
    checksExecuted: 148,
    findingsOpened: 3,
    startedAt: "2 hours ago",
    duration: "1m 44s",
  },
  {
    id: "scn-102",
    target: "app.northstar-fin.example",
    profile: "CVE Banner Match",
    status: "completed",
    checksExecuted: 290,
    findingsOpened: 6,
    startedAt: "Yesterday",
    duration: "3m 08s",
  },
];

export const DEMO_CVES: DemoCveAdvisory[] = [
  {
    cveId: "CVE-2024-21626",
    cvss: 8.6,
    epss: "78.4%",
    kev: true,
    affectedService: "runc / container runtime",
    matchedAssets: 1,
    summary: "Working directory file descriptor leak permitting host filesystem escape.",
  },
  {
    cveId: "CVE-2023-44487",
    cvss: 7.5,
    epss: "94.1%",
    kev: true,
    affectedService: "Envoy / HTTP/2 edge proxy",
    matchedAssets: 2,
    summary: "HTTP/2 Rapid Reset attack causing excessive stream churn and DoS.",
  },
  {
    cveId: "CVE-2024-3094",
    cvss: 10.0,
    epss: "12.0%",
    kev: false,
    affectedService: "OpenSSH / liblzma (not detected)",
    matchedAssets: 0,
    summary: "Mirror check verified zero vulnerable edge SSH packages across verified hosts.",
  },
];

export const DEMO_REPORTS: DemoReport[] = [
  {
    id: "rep-1",
    title: "Northstar Q4 External Posture Executive Brief",
    format: "PDF Executive",
    generatedAt: "20 mins ago",
    scope: "3 verified domains · 14 findings",
  },
  {
    id: "rep-2",
    title: "CI Pipeline Release Gate Findings Export",
    format: "JSON SARIF",
    generatedAt: "2 hours ago",
    scope: "gateway.api.northstar-fin.example",
  },
  {
    id: "rep-3",
    title: "Confirmed Attack Surface Asset Ledger",
    format: "CSV Inventory",
    generatedAt: "Yesterday",
    scope: "28 confirmed assets",
  },
];

export const DEMO_ACTIVITY = [
  {
    id: "act-1",
    action: "scans.run.completed",
    resource_type: "scan",
    actor_type: "scheduler",
    outcome: "success",
    created_at: new Date(Date.now() - 18 * 60_000).toISOString(),
  },
  {
    id: "act-2",
    action: "findings.cve.matched",
    resource_type: "finding",
    actor_type: "cve_mirror",
    outcome: "success",
    created_at: new Date(Date.now() - 20 * 60_000).toISOString(),
  },
  {
    id: "act-3",
    action: "domains.dns_txt.verified",
    resource_type: "domain",
    actor_type: "user",
    outcome: "success",
    created_at: new Date(Date.now() - 18 * 3600_000).toISOString(),
  },
  {
    id: "act-4",
    action: "organizations.policy.updated",
    resource_type: "organization",
    actor_type: "user",
    outcome: "success",
    created_at: new Date(Date.now() - 36 * 3600_000).toISOString(),
  },
  {
    id: "act-5",
    action: "organizations.api_key.created",
    resource_type: "api_key",
    actor_type: "user",
    outcome: "success",
    created_at: new Date(Date.now() - 48 * 3600_000).toISOString(),
  },
];

export const DEMO_SEVERITY_COUNTS: Array<{
  severity: SeverityLevel;
  count: number;
}> = [
  { severity: "critical", count: 2 },
  { severity: "high", count: 4 },
  { severity: "medium", count: 5 },
  { severity: "low", count: 2 },
  { severity: "info", count: 1 },
];

export const DEMO_WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    step: 1,
    title: "1. Security Posture Overview",
    route: "/",
    narration:
      "Start with outcomes rather than plumbing: verified domains, open findings by severity, top prioritized risks, and scan status.",
    highlight: "Inspect any Top Risk to explain the 5-factor formula.",
  },
  {
    step: 2,
    title: "2. Assets, Scans & Explainable Findings",
    route: "/security/findings",
    narration:
      "Demo Mode unlocks the full Security navigation group so you can walk stakeholders through Asset Inventory, Scan History, CVE matching, and Reports.",
    highlight: "Everything operates deterministically without external AI dependency.",
  },
  {
    step: 3,
    title: "3. Audited Emergency Kill Switch",
    route: "/",
    narration:
      "Show operational safety: engaging the Kill Switch requires a >=10 character reason, records an audit event, and pins a workspace-wide paused banner.",
    highlight: "Demo pauses stay isolated to your browser session.",
  },
  {
    step: 4,
    title: "4. Multi-Tenant Governance & Health",
    route: "/settings/governance",
    narration:
      "Infrastructure health (PostgreSQL RLS, Redis broker, scoped API credentials) stays organized inside Governance & Policy and the top-bar popover.",
    highlight: "Return to Live Mode anytime to verify empty/real DB API behavior.",
  },
];
