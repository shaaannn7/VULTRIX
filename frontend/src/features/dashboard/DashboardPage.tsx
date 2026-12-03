import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Boxes,
  Clock,
  FileSearch,
  Gauge,
  Globe,
  Info,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import {
  apiRequest,
  type ApiKey,
  type Member,
  type PaginatedAuditLogs,
} from "../../api/client";
import { useDemoMode } from "../../app/DemoContext";
import { useWorkspace } from "../../app/WorkspaceContext";
import { KillSwitchButton, KillSwitchDialog } from "../../components/governance/KillSwitchDialog";
import {
  Alert,
  Button,
  buttonStyles,
  Card,
  ChecklistItem,
  EmptyState,
  Modal,
  PageHeader,
  ScanStateBadge,
  SeverityBadge,
  SkeletonRows,
  StatCard,
  StatusBadge,
  Tooltip,
} from "../../components/ui/Primitives";
import { cn } from "../../lib/cn";
import {
  DEMO_ACTIVITY,
  DEMO_ASSETS,
  DEMO_DOMAINS,
  DEMO_SEVERITY_COUNTS,
} from "../../lib/demoData";
import { canManageRiskWeights } from "../../lib/killSwitch";

interface RiskFactorMeta {
  label: string;
  barClass: string;
  definition: string;
}

const WEIGHT_META: Record<string, RiskFactorMeta> = {
  severity_cvss: {
    label: "Severity (CVSS)",
    barClass: "bg-sev-critical-solid",
    definition: "Technical impact derived from normalized CVSS vector severity.",
  },
  exploitability: {
    label: "Exploitability",
    barClass: "bg-sev-high-solid",
    definition: "Likelihood of exploitation via public PoCs, weaponized kits, or KEV/EPSS feeds.",
  },
  exposure: {
    label: "Internet Exposure",
    barClass: "bg-sev-low-solid",
    definition: "External network reachability and perimeter surface visibility.",
  },
  asset_criticality: {
    label: "Asset Criticality",
    barClass: "bg-accent",
    definition: "Assigned business criticality tier for the affected host or service.",
  },
  confidence_age: {
    label: "Confidence & Age",
    barClass: "bg-sev-info-solid",
    definition:
      "Scanner certainty and persistence duration. Combined at 10% in Phase 1; independent Confidence and Age weights ship in Phase 4.",
  },
};

const DEFAULT_WEIGHTS: Record<string, number> = {
  severity_cvss: 0.3,
  exploitability: 0.25,
  exposure: 0.2,
  asset_criticality: 0.15,
  confidence_age: 0.1,
};

const DEFAULT_SIGNALS: Record<string, number> = {
  severity_cvss: 58,
  exploitability: 45,
  exposure: 62,
  asset_criticality: 50,
  confidence_age: 72,
};

function outcomeTone(outcome: string): "success" | "warning" | "danger" | "neutral" {
  if (outcome === "denied") return "warning";
  if (outcome === "failure" || outcome === "error") return "danger";
  return "neutral";
}

function scoreBand(score: number): {
  label: string;
  severity: "critical" | "high" | "medium" | "low";
} {
  if (score >= 80) return { label: "Critical", severity: "critical" };
  if (score >= 60) return { label: "High", severity: "high" };
  if (score >= 35) return { label: "Medium", severity: "medium" };
  return { label: "Low", severity: "low" };
}

function onboardingDismissKey(orgId?: string | null): string {
  return `vultrix_onboarding_dismissed_${orgId ?? "none"}`;
}

/**
 * Primary Security Posture Overview page highlighting outcomes, onboarding, scan controls, and weights.
 */
export function DashboardPage() {
  const { activeOrgId, orgs } = useWorkspace();
  const { demoMode, setDemoMode, demoPaused, findings, setInspectedFinding } = useDemoMode();
  const activeOrg = orgs.find((o) => o.id === activeOrgId);
  const qc = useQueryClient();
  const effectivePaused = demoMode ? demoPaused : Boolean(activeOrg?.kill_switch_paused);

  const [killSwitchOpen, setKillSwitchOpen] = useState(false);
  const [killSwitchError, setKillSwitchError] = useState<string | null>(null);
  const [addDomainOpen, setAddDomainOpen] = useState(false);
  const [signals, setSignals] = useState<Record<string, number>>(DEFAULT_SIGNALS);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!activeOrgId) {
      setDismissed(false);
      return;
    }
    try {
      setDismissed(localStorage.getItem(onboardingDismissKey(activeOrgId)) === "true");
    } catch {
      setDismissed(false);
    }
  }, [activeOrgId]);

  const membersQuery = useQuery({
    queryKey: ["members", activeOrgId],
    enabled: Boolean(activeOrgId),
    queryFn: () => apiRequest<Member[]>(`/orgs/${activeOrgId}/members`),
    retry: false,
  });

  const keysQuery = useQuery({
    queryKey: ["api-keys", activeOrgId],
    enabled: Boolean(activeOrgId),
    queryFn: () => apiRequest<ApiKey[]>(`/orgs/${activeOrgId}/api-keys`),
    retry: false,
  });

  const auditQuery = useQuery({
    queryKey: ["audit-logs", activeOrgId, "recent-activity"],
    enabled: Boolean(activeOrgId),
    queryFn: () => apiRequest<PaginatedAuditLogs>(`/orgs/${activeOrgId}/audit-logs?limit=5`),
    retry: false,
  });

  const memberCount = membersQuery.data?.length ?? 0;
  const activeKeyCount = keysQuery.data?.filter((k) => !k.revoked_at).length ?? 0;

  const onboardingSteps = [
    {
      stepNumber: 1,
      title: "Verify a domain",
      description: "Prove ownership via DNS TXT or HTTP token before discovery begins.",
      done: demoMode,
      soon: !demoMode,
      to: demoMode ? "/security/assets" : undefined,
      actionLabel: demoMode ? "View domains" : undefined,
    },
    {
      stepNumber: 2,
      title: "Run first discovery",
      description: "Enumerate internet-facing services, endpoints, and certificates.",
      done: demoMode,
      soon: !demoMode,
      to: demoMode ? "/security/scans" : undefined,
      actionLabel: demoMode ? "View scans" : undefined,
    },
    {
      stepNumber: 3,
      title: "Review findings",
      description: "Inspect prioritized exposures ranked by composite risk score.",
      done: demoMode,
      soon: !demoMode,
      to: demoMode ? "/security/findings" : undefined,
      actionLabel: demoMode ? "Review" : undefined,
    },
    {
      stepNumber: 4,
      title: "Invite a teammate",
      description: "Delegate access with least-privilege RBAC roles.",
      done: demoMode || memberCount > 1,
      to: "/settings/members",
      actionLabel: "Invite",
    },
    {
      stepNumber: 5,
      title: "Create an API key",
      description: "Authenticate CI pipelines and automated security checks.",
      done: activeKeyCount > 0,
      to: "/settings/api-keys",
      actionLabel: "Create key",
    },
  ];

  const completedSteps = onboardingSteps.filter((s) => s.done).length;
  const allComplete = completedSteps === onboardingSteps.length;
  const canDismissChecklist = completedSteps >= 1;

  const handleDismissOnboarding = () => {
    if (!canDismissChecklist || !activeOrgId) return;
    setDismissed(true);
    try {
      localStorage.setItem(onboardingDismissKey(activeOrgId), "true");
    } catch {
      // Ignore storage errors cleanly.
    }
  };

  const weights =
    activeOrg?.risk_weights_json && Object.keys(activeOrg.risk_weights_json).length > 0
      ? activeOrg.risk_weights_json
      : DEFAULT_WEIGHTS;
  const totalWeight = Object.values(weights).reduce((acc, v) => acc + v, 0) || 1;
  const totalWeightPct = Math.round(totalWeight * 100);

  const compositeScore = Math.round(
    Object.entries(weights).reduce(
      (sum, [key, weight]) => sum + (weight / totalWeight) * (signals[key] ?? 50),
      0
    )
  );
  const previewBand = scoreBand(compositeScore);
  const canEditWeights = canManageRiskWeights(activeOrg?.caller_role);

  return (
    <div data-slot="dashboard-page" className="space-y-6">
      {/* 1. Outcome-Focused Header */}
      <PageHeader
        title="Overview"
        subtitle="Your organization's security posture at a glance."
        meta={
          <>
            {activeOrg?.caller_role && (
              <StatusBadge tone="neutral">{activeOrg.caller_role}</StatusBadge>
            )}
            {demoMode && <StatusBadge tone="info">Demo data</StatusBadge>}
          </>
        }
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                void membersQuery.refetch();
                void keysQuery.refetch();
                void auditQuery.refetch();
                void qc.invalidateQueries({ queryKey: ["health-ready"] });
              }}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Refresh
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setAddDomainOpen(true)}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              Add domain
            </Button>
          </>
        }
      />

      {killSwitchError && <Alert tone="error">{killSwitchError}</Alert>}

      {/* 2. Onboarding Checklist (shown until complete, dismissible once step progress starts) */}
      {!allComplete && !dismissed && (
        <Card
          title="Get started with VULTRIX"
          description="Complete workspace setup to begin continuous discovery and risk triage."
          action={
            <div className="flex items-center gap-2">
              <StatusBadge tone={completedSteps > 0 ? "accent" : "neutral"}>
                {completedSteps} / {onboardingSteps.length} Complete
              </StatusBadge>
              {canDismissChecklist ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={handleDismissOnboarding}
                >
                  Dismiss
                </Button>
              ) : (
                <Tooltip
                  align="end"
                  content="Complete your first available onboarding step before dismissing this checklist."
                >
                  <Button type="button" size="sm" variant="ghost" aria-disabled="true">
                    Dismiss
                  </Button>
                </Tooltip>
              )}
            </div>
          }
        >
          <div className="mb-4 h-1.5 w-full overflow-hidden rounded-sm bg-surface-inset">
            <div
              style={{ transform: `scaleX(${completedSteps / onboardingSteps.length})` }}
              className="h-full w-full origin-left bg-accent transition-transform duration-150 ease-out"
            />
          </div>
          <ul className="divide-y divide-edge">
            {onboardingSteps.map((step) => (
              <ChecklistItem
                key={step.stepNumber}
                stepNumber={step.stepNumber}
                title={step.title}
                description={step.description}
                done={step.done}
                soon={step.soon}
                to={step.to}
                actionLabel={step.actionLabel}
              />
            ))}
          </ul>
        </Card>
      )}

      {/* 3. Posture KPI Row (honest empty states in Live Mode; rich scenario in Demo Mode) */}
      <section aria-label="Security posture summary" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Open findings"
          icon={ShieldAlert}
          value={demoMode ? 14 : undefined}
          emptyMessage="No data yet. Verify a domain to start."
        >
          <div className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Severity breakdown">
            {demoMode ? (
              DEMO_SEVERITY_COUNTS.map((item) => (
                <SeverityBadge
                  key={item.severity}
                  severity={item.severity}
                  label={`${item.severity[0]?.toUpperCase()}${item.severity.slice(1)} ${item.count}`}
                />
              ))
            ) : (
              <>
                <SeverityBadge severity="critical" label="Critical" />
                <SeverityBadge severity="high" label="High" />
                <SeverityBadge severity="medium" label="Medium" />
                <SeverityBadge severity="low" label="Low" />
                <SeverityBadge severity="info" label="Info" />
              </>
            )}
          </div>
        </StatCard>

        <StatCard
          label="Verified domains"
          icon={Globe}
          value={demoMode ? DEMO_DOMAINS.length : undefined}
          detail={demoMode ? "DNS TXT & HTTP verified" : undefined}
          emptyMessage="No data yet. Verify a domain to start."
        />
        <StatCard
          label="Confirmed assets"
          icon={Boxes}
          value={demoMode ? 28 : undefined}
          detail={demoMode ? `${DEMO_ASSETS.length} Tiered services highlighted` : undefined}
          emptyMessage="No data yet. Verify a domain to start."
        />
        <StatCard
          label="Last scan"
          icon={Clock}
          value={demoMode ? "18m ago" : undefined}
          detail={demoMode ? "Passive Discovery · 412 checks" : undefined}
          emptyMessage="No data yet. Verify a domain to start."
        />
        <StatCard
          label="Org risk score"
          icon={Gauge}
          value={demoMode ? "74 / 100" : undefined}
          detail={
            demoMode ? (
              <div className="flex items-center gap-1.5">
                <SeverityBadge severity="high" label="High exposure" />
              </div>
            ) : undefined
          }
          emptyMessage="No data yet. Verify a domain to start."
        />
      </section>

      {/* 4. Two Columns: Top Risks & Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card
          className="lg:col-span-6"
          title="Top risks"
          description={
            demoMode
              ? "Click any risk below to inspect its deterministic 5-factor score breakdown."
              : "Highest-priority exposures once discovery and validation run."
          }
          action={
            demoMode ? (
              <Link
                to="/security/findings"
                className="inline-flex items-center gap-1 font-mono-tech text-xs font-medium text-accent-text hover:underline"
              >
                All findings
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            ) : undefined
          }
        >
          {demoMode ? (
            <div className="divide-y divide-edge">
              {findings.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityBadge severity={item.severity} />
                      <span className="font-mono-tech text-xs font-semibold text-ink">
                        {item.score}/100
                      </span>
                      {item.cveId && <StatusBadge tone="info">{item.cveId}</StatusBadge>}
                    </div>
                    <p className="text-sm font-medium text-ink truncate">{item.title}</p>
                    <p className="font-mono-tech text-xs text-ink-subtle truncate">{item.asset}</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setInspectedFinding(item)}
                    className="shrink-0"
                  >
                    Inspect
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={ShieldAlert}
              title="No top risks yet"
              description="No data yet. Verify a domain and run discovery to surface prioritized findings across your attack surface."
              compact
            />
          )}
        </Card>

        <Card
          className="lg:col-span-6"
          title="Recent activity"
          description="Latest workspace actions from the audit log."
          action={
            <Link
              to="/settings/audit-logs"
              className="inline-flex items-center gap-1 font-mono-tech text-xs font-medium text-accent-text hover:underline"
            >
              View audit log
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          }
        >
          {demoMode ? (
            <div className="divide-y divide-edge">
              {DEMO_ACTIVITY.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-mono-tech text-xs font-semibold text-ink truncate">
                      {ev.action}
                    </p>
                    <p className="text-xs text-ink-subtle">
                      {ev.resource_type} · {ev.actor_type}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <StatusBadge tone={outcomeTone(ev.outcome)}>{ev.outcome}</StatusBadge>
                    <span className="font-mono-tech text-xs text-ink-subtle">
                      {new Date(ev.created_at).toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : auditQuery.isLoading ? (
            <SkeletonRows rows={4} />
          ) : auditQuery.isError ? (
            <Alert tone="error" onRetry={() => void auditQuery.refetch()}>
              Unable to load recent workspace activity.
            </Alert>
          ) : !auditQuery.data?.items.length ? (
            <EmptyState
              icon={FileSearch}
              title="No activity recorded yet"
              description="Workspace updates, member changes, and API key actions appear here automatically."
              compact
            />
          ) : (
            <div className="divide-y divide-edge">
              {auditQuery.data.items.slice(0, 5).map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="font-mono-tech text-xs font-semibold text-ink truncate">
                      {ev.action}
                    </p>
                    <p className="text-xs text-ink-subtle">
                      {ev.resource_type} · {ev.actor_type}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <StatusBadge tone={outcomeTone(ev.outcome)}>{ev.outcome}</StatusBadge>
                    <span className="font-mono-tech text-xs text-ink-subtle">
                      {new Date(ev.created_at).toLocaleString()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* 5. Scan Controls & Policy Summary Strip */}
      <Card
        title="Scan controls & policy"
        description="Pause all scanning instantly. Policy limits apply to every scan."
        action={<ScanStateBadge paused={effectivePaused} />}
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-md border border-edge bg-surface-inset p-4">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <Activity className="size-4 text-ink-subtle" aria-hidden="true" />
                <span className="text-sm font-semibold text-ink">Emergency kill switch</span>
              </div>
              <p className="text-sm text-ink-muted">
                {effectivePaused
                  ? "Scanning is paused. All active and queued scans are halted until resumed."
                  : "Scanning is active. Only verified domains can be scanned."}
              </p>
            </div>
            <KillSwitchButton
              org={activeOrg}
              pauseLabel="Engage Kill Switch"
              resumeLabel="Resume scanning"
              onOpenDialog={() => setKillSwitchOpen(true)}
              className="shrink-0"
            />
          </div>

          <div
            aria-label="Policy limits summary"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 border-t border-edge pt-4"
          >
            <Link
              to="/settings/governance"
              className="group rounded-md border border-edge bg-surface-inset p-3.5 transition-[border-color] duration-150 hover:border-accent"
            >
              <div className="flex items-center justify-between text-xs font-medium text-ink-muted group-hover:text-ink">
                <span>Data retention</span>
                <ArrowRight className="size-3.5 text-ink-subtle" aria-hidden="true" />
              </div>
              <p className="mt-1 font-mono-tech text-sm font-semibold text-ink">
                {activeOrg?.retention_days ?? 365} days
              </p>
            </Link>

            <Link
              to="/settings/governance"
              className="group rounded-md border border-edge bg-surface-inset p-3.5 transition-[border-color] duration-150 hover:border-accent"
            >
              <div className="flex items-center justify-between text-xs font-medium text-ink-muted group-hover:text-ink">
                <span>Internal networks</span>
                <ArrowRight className="size-3.5 text-ink-subtle" aria-hidden="true" />
              </div>
              <p className="mt-1 text-xs font-semibold text-ink">
                {activeOrg?.internal_scan_allowed
                  ? "Allowed (explicit instance opt-in)"
                  : "Blocked (RFC1918, loopback, metadata)"}
              </p>
            </Link>

            <Link
              to="/settings/governance"
              className="group rounded-md border border-edge bg-surface-inset p-3.5 transition-[border-color] duration-150 hover:border-accent"
            >
              <div className="flex items-center justify-between text-xs font-medium text-ink-muted group-hover:text-ink">
                <span>Max concurrent scans</span>
                <ArrowRight className="size-3.5 text-ink-subtle" aria-hidden="true" />
              </div>
              <p className="mt-1 font-mono-tech text-sm font-semibold text-ink">
                {activeOrg?.max_concurrent_scans ?? 5} at a time
              </p>
            </Link>

            <Link
              to="/settings/governance"
              className="group rounded-md border border-edge bg-surface-inset p-3.5 transition-[border-color] duration-150 hover:border-accent"
            >
              <div className="flex items-center justify-between text-xs font-medium text-ink-muted group-hover:text-ink">
                <span>AI analysis</span>
                <ArrowRight className="size-3.5 text-ink-subtle" aria-hidden="true" />
              </div>
              <p className="mt-1 text-xs font-semibold text-ink">
                {activeOrg?.ai_enabled
                  ? "Enabled for finding enrichment."
                  : "Off. Scanning works without it."}
              </p>
            </Link>
          </div>
        </div>
      </Card>

      {/* 6. Risk Scoring Model (below the fold; 5 distinct non-grey colors + inspectable definitions) */}
      <Card
        title="Risk weight model"
        description="How findings are ranked. Scores are explainable and fully configurable."
        action={
          <div className="flex items-center gap-2">
            <StatusBadge tone="success">Total {totalWeightPct}%</StatusBadge>
            <Tooltip
              align="end"
              content={
                canEditWeights
                  ? "Custom weight editing unlocks when risk engine tuning launches."
                  : "Only org_owner or security_admin roles can edit risk weights."
              }
            >
              <Button type="button" size="sm" variant="secondary" aria-disabled="true">
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                Edit (Soon)
              </Button>
            </Tooltip>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Proportional 5-segment color bar — zero grey segments */}
          <div
            className="flex h-3 w-full overflow-hidden rounded-sm bg-surface-inset"
            role="img"
            aria-label="5-factor risk scoring weight distribution totaling 100%"
          >
            {Object.entries(weights).map(([key, value]) => {
              const pct = Math.round((value / totalWeight) * 100);
              const meta = WEIGHT_META[key] ?? {
                label: key,
                barClass: "bg-accent",
                definition: "Risk scoring factor.",
              };
              return (
                <div
                  key={key}
                  style={{ width: `${pct}%` }}
                  className={meta.barClass}
                  title={`${meta.label}: ${pct}%`}
                />
              );
            })}
          </div>

          {/* Hover & Keyboard-Focus Inspectable Factor Legend */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {Object.entries(weights).map(([key, value]) => {
              const pct = Math.round((value / totalWeight) * 100);
              const meta = WEIGHT_META[key] ?? {
                label: key,
                barClass: "bg-accent",
                definition: "Risk scoring factor.",
              };
              return (
                <Tooltip key={key} content={meta.definition} align="start" className="w-full">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 rounded-md border border-edge bg-surface-inset px-3 py-2.5 text-left transition-[border-color] duration-150 hover:border-edge-strong cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn("inline-block size-2.5 shrink-0 rounded-xs", meta.barClass)}
                        aria-hidden="true"
                      />
                      <span className="truncate text-xs font-medium text-ink">{meta.label}</span>
                    </span>
                    <span className="flex items-center gap-1 shrink-0 font-mono-tech text-xs font-semibold text-ink-muted">
                      {pct}%
                      <Info className="size-3 text-ink-subtle" aria-hidden="true" />
                    </span>
                  </button>
                </Tooltip>
              );
            })}
          </div>

          <p className="text-xs text-ink-subtle">
            Note: In Phase 1, detection certainty and finding age share the combined{" "}
            <strong className="text-ink-muted">Confidence &amp; Age (10%)</strong> factor in the
            tenant risk formula; independent weight controls arrive in Phase 4.
          </p>

          {/* Optional Collapsible Score Preview Simulator */}
          <details className="rounded-md border border-edge bg-surface-inset p-3.5">
            <summary className="cursor-pointer select-none text-xs font-semibold text-ink hover:text-accent-text">
              Preview score calculation against sample finding signals (Composite preview:{" "}
              <span className="font-mono-tech">{compositeScore}/100</span>)
            </summary>
            <div className="mt-4 space-y-3 border-t border-edge pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono-tech text-sm font-semibold text-ink">
                    Simulated score: {compositeScore}
                  </span>
                  <SeverityBadge severity={previewBand.severity} label={previewBand.label} />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSignals(DEFAULT_SIGNALS)}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Reset sample signals
                </Button>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {Object.entries(weights).map(([key, value]) => {
                  const weightPct = Math.round((value / totalWeight) * 100);
                  const signalVal = signals[key] ?? 50;
                  const meta = WEIGHT_META[key] ?? {
                    label: key,
                    barClass: "bg-accent",
                    definition: "Risk factor.",
                  };
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">
                          {meta.label} ({weightPct}%)
                        </span>
                        <span className="font-mono-tech text-ink-muted">{signalVal} / 100</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={signalVal}
                        aria-label={`${meta.label} signal score`}
                        onChange={(e) =>
                          setSignals((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                        }
                        className="h-1.5 w-full cursor-pointer accent-accent"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </details>
        </div>
      </Card>

      <KillSwitchDialog
        org={activeOrg}
        open={killSwitchOpen}
        onOpenChange={setKillSwitchOpen}
        onError={setKillSwitchError}
      />

      <Modal
        open={addDomainOpen}
        onOpenChange={setAddDomainOpen}
        title={demoMode ? "Verified demo domains" : "Domain discovery (Coming soon)"}
        description={
          demoMode
            ? "Simulated root domains registered in Northstar Financial Ops (Demo)."
            : "Root domain registration, DNS/HTTP verification, and automated asset enumeration open in Phase 2."
        }
      >
        {demoMode ? (
          <div className="space-y-3 text-sm text-ink-muted">
            {DEMO_DOMAINS.map((dom) => (
              <div
                key={dom.id}
                className="flex items-center justify-between rounded-md border border-edge bg-surface-inset px-3 py-2.5"
              >
                <div>
                  <p className="font-mono-tech text-xs font-semibold text-ink">{dom.domain}</p>
                  <p className="text-xs text-ink-subtle">
                    {dom.verificationMethod} · {dom.assetCount} assets
                  </p>
                </div>
                <StatusBadge tone="success" dot>
                  Verified
                </StatusBadge>
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setAddDomainOpen(false)}>
                Close
              </Button>
              <Link
                to="/security/assets"
                onClick={() => setAddDomainOpen(false)}
                className={buttonStyles({ variant: "primary", size: "md" })}
              >
                Inspect Demo Assets
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-sm text-ink-muted">
            <p>
              No scanning targets are required during workspace onboarding. Enable Demo Mode to walk
              through verified domains, asset inventory, scans, and explainable risk scoring right
              now.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setAddDomainOpen(false)}>
                Close
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setDemoMode(true);
                  setAddDomainOpen(false);
                }}
              >
                <Play className="size-3.5" aria-hidden="true" />
                Preview in Demo Mode
              </Button>
              <Link
                to="/settings/members"
                onClick={() => setAddDomainOpen(false)}
                className={buttonStyles({ variant: "primary", size: "md" })}
              >
                Invite teammates
              </Link>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
