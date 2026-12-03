import { useState } from "react";
import {
  Boxes,
  Download,
  FileText,
  Globe,
  Play,
  Radar,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { useDemoMode } from "../../app/DemoContext";
import {
  DEMO_ASSETS,
  DEMO_CVES,
  DEMO_DOMAINS,
  DEMO_REPORTS,
  DEMO_SCANS,
  type DemoFinding,
} from "../../lib/demoData";
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
  SeverityBadge,
  StatusBadge,
} from "../../components/ui/Primitives";

function DemoModeRequired({ title }: { title: string }) {
  const { setDemoMode } = useDemoMode();
  return (
    <div data-slot="demo-gate" className="space-y-6">
      <PageHeader
        title={title}
        subtitle="Scheduled for Phase 2+ backend delivery. Turn on Demo Mode to explore simulated workflows."
        meta={<StatusBadge tone="neutral">Coming Soon</StatusBadge>}
      />
      <Card>
        <EmptyState
          icon={Play}
          title={`${title} API not enabled in Phase 1`}
          description="Turn on interactive Demo Mode to preview verified asset discovery, scan runs, explainable findings, and executive reporting with sample security data."
          action={
            <Button type="button" onClick={() => setDemoMode(true)}>
              <Play className="size-4" aria-hidden="true" />
              Enable Demo Mode
            </Button>
          }
        />
      </Card>
    </div>
  );
}

/** Simulated Phase 2 Domains & Assets view visible cleanly during Demo Mode presentations. */
export function DemoAssetsPage() {
  const { demoMode } = useDemoMode();
  if (!demoMode) return <DemoModeRequired title="Assets" />;

  return (
    <div data-slot="demo-assets-page" className="space-y-6">
      <PageHeader
        title="Assets & Verified Domains"
        subtitle="Authorized root domains and discovered attack surface services."
        meta={<StatusBadge tone="info">Demo preview · Simulated data</StatusBadge>}
      />

      <Card title="Verified Domains" description="Ownership confirmed via DNS TXT or HTTP token prior to scanning.">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {DEMO_DOMAINS.map((d) => (
            <div
              key={d.id}
              className="rounded-md border border-edge bg-surface-inset p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-mono-tech text-xs font-semibold text-ink">
                  <Globe className="size-3.5 text-accent-text" aria-hidden="true" />
                  {d.domain}
                </span>
                <StatusBadge tone="success" dot>
                  Verified
                </StatusBadge>
              </div>
              <p className="text-xs text-ink-subtle">
                {d.verificationMethod} · {d.verifiedAt}
              </p>
              <p className="font-mono-tech text-xs font-medium text-ink">
                {d.assetCount} confirmed assets
              </p>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Confirmed Assets Inventory" description="Normalized host, port, service fingerprint, and criticality tier.">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-edge font-mono-tech text-xs uppercase text-ink-subtle">
              <tr>
                <th className="py-2.5 pe-4">Host</th>
                <th className="py-2.5 pe-4">IP / Ports</th>
                <th className="py-2.5 pe-4">Service</th>
                <th className="py-2.5 pe-4">Criticality</th>
                <th className="py-2.5 text-end">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {DEMO_ASSETS.map((a) => (
                <tr key={a.id} className="hover:bg-surface-inset/60">
                  <td className="py-3 pe-4 font-mono-tech text-xs font-semibold text-ink">
                    <span className="inline-flex items-center gap-2">
                      <Boxes className="size-3.5 text-ink-subtle" aria-hidden="true" />
                      {a.host}
                    </span>
                  </td>
                  <td className="py-3 pe-4 font-mono-tech text-xs text-ink-muted">
                    {a.ip} ({a.ports})
                  </td>
                  <td className="py-3 pe-4 text-xs text-ink-muted">{a.service}</td>
                  <td className="py-3 pe-4">
                    <StatusBadge tone="neutral">{a.criticality}</StatusBadge>
                  </td>
                  <td className="py-3 text-end font-mono-tech text-xs text-ink-subtle">
                    {a.lastSeen}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/** Simulated Phase 2-3 Scan Execution History view during Demo Mode. */
export function DemoScansPage() {
  const { demoMode, demoPaused } = useDemoMode();
  if (!demoMode) return <DemoModeRequired title="Scans" />;

  return (
    <div data-slot="demo-scans-page" className="space-y-6">
      <PageHeader
        title="Scans"
        subtitle="Ephemeral sandboxed discovery runs using non-intrusive default profiles."
        meta={<StatusBadge tone="info">Demo preview · Simulated data</StatusBadge>}
      />

      <Card
        title="Recent Scan Executions"
        description="Scheduled and on-demand runs respect workspace concurrency and emergency kill-switch interlocks."
        action={
          <StatusBadge tone={demoPaused ? "warning" : "success"} dot>
            {demoPaused ? "Queue Paused" : "Workers Ready"}
          </StatusBadge>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-edge font-mono-tech text-xs uppercase text-ink-subtle">
              <tr>
                <th className="py-2.5 pe-4">Target Scope</th>
                <th className="py-2.5 pe-4">Profile</th>
                <th className="py-2.5 pe-4">Checks</th>
                <th className="py-2.5 pe-4">Findings</th>
                <th className="py-2.5 pe-4">Duration</th>
                <th className="py-2.5 text-end">Started</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {DEMO_SCANS.map((s) => (
                <tr key={s.id} className="hover:bg-surface-inset/60">
                  <td className="py-3 pe-4 font-mono-tech text-xs font-semibold text-ink">
                    <span className="inline-flex items-center gap-2">
                      <Radar className="size-3.5 text-accent-text" aria-hidden="true" />
                      {s.target}
                    </span>
                  </td>
                  <td className="py-3 pe-4 text-xs text-ink-muted">{s.profile}</td>
                  <td className="py-3 pe-4 font-mono-tech text-xs text-ink">{s.checksExecuted}</td>
                  <td className="py-3 pe-4 font-mono-tech text-xs text-ink">{s.findingsOpened}</td>
                  <td className="py-3 pe-4 font-mono-tech text-xs text-ink-subtle">
                    {s.duration}
                  </td>
                  <td className="py-3 text-end font-mono-tech text-xs text-ink-subtle">
                    {s.startedAt}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/** Simulated Phase 4 Prioritized Findings view with interactive score inspector during Demo Mode. */
export function DemoFindingsPage() {
  const { demoMode, findings, setInspectedFinding } = useDemoMode();
  const [severityFilter, setSeverityFilter] = useState<"all" | DemoFinding["severity"]>("all");

  if (!demoMode) return <DemoModeRequired title="Findings" />;

  const visible =
    severityFilter === "all"
      ? findings
      : findings.filter((f) => f.severity === severityFilter);

  return (
    <div data-slot="demo-findings-page" className="space-y-6">
      <PageHeader
        title="Findings"
        subtitle="Deduplicated exposures ranked deterministically by your organization's risk weights."
        meta={<StatusBadge tone="info">Demo preview · Simulated data</StatusBadge>}
      />

      <Card
        title={`Open Exposures (${visible.length})`}
        description="Select any finding to inspect how the 5-factor formula calculated its composite score."
        action={
          <div className="flex flex-wrap gap-1.5">
            {(["all", "critical", "high", "medium"] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={
                  severityFilter === sev
                    ? "h-8 rounded-sm border border-accent-border bg-accent-soft px-2.5 font-mono-tech text-xs font-semibold text-accent-text capitalize cursor-pointer"
                    : "h-8 rounded-sm border border-edge bg-surface-inset px-2.5 font-mono-tech text-xs text-ink-subtle hover:text-ink capitalize cursor-pointer"
                }
              >
                {sev}
              </button>
            ))}
          </div>
        }
      >
        <div className="divide-y divide-edge">
          {visible.map((f) => (
            <div
              key={f.id}
              className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityBadge severity={f.severity} />
                  {f.cveId && <StatusBadge tone="info">{f.cveId}</StatusBadge>}
                  <span className="font-mono-tech text-xs text-ink-subtle">
                    Score {f.score}/100
                  </span>
                </div>
                <p className="text-sm font-semibold text-ink">{f.title}</p>
                <p className="font-mono-tech text-xs text-ink-muted">{f.asset}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setInspectedFinding(f)}
                className="shrink-0"
              >
                <ShieldAlert className="size-3.5" aria-hidden="true" />
                Inspect score
              </Button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/** Simulated Phase 4 Local CVE Mirror & KEV/EPSS Enrichment view during Demo Mode. */
export function DemoCveIntelPage() {
  const { demoMode } = useDemoMode();
  if (!demoMode) return <DemoModeRequired title="CVE Intelligence" />;

  return (
    <div data-slot="demo-cve-page" className="space-y-6">
      <PageHeader
        title="CVE Intelligence"
        subtitle="Air-gap capable NVD/KEV/EPSS mirror matched against confirmed asset versions."
        meta={<StatusBadge tone="info">Demo preview · Simulated data</StatusBadge>}
      />

      <Card title="Local CVE Advisories" description="Zero external API lookups required during scan scoring.">
        <div className="divide-y divide-edge">
          {DEMO_CVES.map((cve) => (
            <div
              key={cve.cveId}
              className="flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono-tech text-sm font-semibold text-ink">
                    <Sparkles className="size-3.5 text-accent-text" aria-hidden="true" />
                    {cve.cveId}
                  </span>
                  <StatusBadge tone="neutral">CVSS {cve.cvss.toFixed(1)}</StatusBadge>
                  <StatusBadge tone="neutral">EPSS {cve.epss}</StatusBadge>
                  {cve.kev && <StatusBadge tone="danger">CISA KEV</StatusBadge>}
                </div>
                <p className="text-xs text-ink-muted">{cve.summary}</p>
              </div>
              <div className="shrink-0 font-mono-tech text-xs text-ink">
                {cve.matchedAssets} matched asset{cve.matchedAssets === 1 ? "" : "s"}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/** Simulated Phase 5 Executive & SARIF Reports view during Demo Mode. */
export function DemoReportsPage() {
  const { demoMode, findings } = useDemoMode();
  if (!demoMode) return <DemoModeRequired title="Reports" />;

  const handleDownloadSample = (title: string) => {
    const payload = {
      generated_at: new Date().toISOString(),
      mode: "demo_simulation",
      report_title: title,
      findings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "vultrix-demo-posture-report.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div data-slot="demo-reports-page" className="space-y-6">
      <PageHeader
        title="Reports"
        subtitle="Audit-ready executive summaries and machine-readable CI exports."
        meta={<StatusBadge tone="info">Demo preview · Simulated data</StatusBadge>}
      />

      <Card title="Sample Generated Reports" description="Download a JSON sample artifact populated with demo findings.">
        <div className="divide-y divide-edge">
          {DEMO_REPORTS.map((r) => (
            <div
              key={r.id}
              className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <FileText className="size-4 text-ink-subtle" aria-hidden="true" />
                  <p className="text-sm font-semibold text-ink">{r.title}</p>
                  <StatusBadge tone="neutral">{r.format}</StatusBadge>
                </div>
                <p className="font-mono-tech text-xs text-ink-subtle">
                  {r.scope} · Generated {r.generatedAt}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => handleDownloadSample(r.title)}
              >
                <Download className="size-3.5" aria-hidden="true" />
                Download Sample JSON
              </Button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
