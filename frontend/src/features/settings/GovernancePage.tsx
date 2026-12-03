import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  KeyRound,
  RefreshCw,
  Save,
  Server,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  apiRequest,
  ApiError,
  fetchReadiness,
  type ApiKey,
  type Member,
  type UserProfile,
} from "../../api/client";
import { useWorkspace } from "../../app/WorkspaceContext";
import { KillSwitchButton, KillSwitchDialog } from "../../components/governance/KillSwitchDialog";
import {
  Alert,
  Button,
  Input,
  PageHeader,
  Panel,
  ScanStateBadge,
  SkeletonRows,
  StatusBadge,
} from "../../components/ui/Primitives";

/** Governance, Retention Policies, System Health, Emergency Controls, and Operator Directory. */
export function GovernancePage() {
  const { operator, orgs, activeOrgId, setActiveOrgId, refreshWorkspace } = useWorkspace();
  const activeOrg = orgs.find((o) => o.id === activeOrgId) ?? null;
  const qc = useQueryClient();

  const [orgName, setOrgName] = useState(activeOrg?.name ?? "");
  const [retentionDays, setRetentionDays] = useState(String(activeOrg?.retention_days ?? 365));
  const [internalScanAllowed, setInternalScanAllowed] = useState(
    Boolean(activeOrg?.internal_scan_allowed)
  );
  const [operatorName, setOperatorName] = useState(operator?.full_name ?? "Workspace Operator");
  const [collabEmail, setCollabEmail] = useState("");
  const [collabName, setCollabName] = useState("");
  const [deleteSlugConfirm, setDeleteSlugConfirm] = useState("");
  const [copiedId, setCopiedId] = useState(false);
  const [killSwitchOpen, setKillSwitchOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
    null
  );
  const [busySection, setBusySection] = useState<string | null>(null);

  const readinessQuery = useQuery({
    queryKey: ["health-ready"],
    queryFn: fetchReadiness,
    retry: false,
    staleTime: 15_000,
  });

  const keysQuery = useQuery({
    queryKey: ["api-keys", activeOrgId],
    enabled: Boolean(activeOrgId),
    queryFn: () => apiRequest<ApiKey[]>(`/orgs/${activeOrgId}/api-keys`),
    retry: false,
  });

  const membersQuery = useQuery({
    queryKey: ["members", activeOrgId],
    enabled: Boolean(activeOrgId),
    queryFn: () => apiRequest<Member[]>(`/orgs/${activeOrgId}/members`),
    retry: false,
  });

  useEffect(() => {
    if (activeOrg) {
      setOrgName(activeOrg.name);
      setRetentionDays(String(activeOrg.retention_days));
      setInternalScanAllowed(activeOrg.internal_scan_allowed);
      setDeleteSlugConfirm("");
    }
  }, [activeOrg]);

  useEffect(() => {
    if (operator) {
      setOperatorName(operator.full_name);
    }
  }, [operator]);

  const handleSaveOrgPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setFeedback(null);
    setBusySection("policy");
    try {
      await apiRequest(`/orgs/${activeOrg.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: orgName.trim(),
          retention_days: Number(retentionDays),
          internal_scan_allowed: internalScanAllowed,
        }),
      });
      await refreshWorkspace();
      await qc.invalidateQueries({ queryKey: ["audit-logs", activeOrg.id] });
      setFeedback({ tone: "success", text: "Organization policy updated and audit-logged." });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Failed to update organization policy.",
      });
    } finally {
      setBusySection(null);
    }
  };

  const handleSaveOperator = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusySection("operator");
    try {
      await apiRequest<UserProfile>("/users/me", {
        method: "PATCH",
        body: JSON.stringify({ full_name: operatorName.trim() }),
      });
      await refreshWorkspace();
      setFeedback({ tone: "success", text: "Workspace operator profile updated." });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Failed to update operator profile.",
      });
    } finally {
      setBusySection(null);
    }
  };

  const handleCreateDirectoryUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusySection("collab");
    try {
      const created = await apiRequest<UserProfile>("/users", {
        method: "POST",
        body: JSON.stringify({ email: collabEmail.trim(), full_name: collabName.trim() }),
      });
      setCollabEmail("");
      setCollabName("");
      setFeedback({
        tone: "success",
        text: `Directory profile created for ${created.email}.`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Failed to create directory profile.",
      });
    } finally {
      setBusySection(null);
    }
  };

  const handleDeleteOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg || deleteSlugConfirm !== activeOrg.slug) return;
    setFeedback(null);
    setBusySection("delete");
    try {
      await apiRequest(`/orgs/${activeOrg.id}`, { method: "DELETE" });
      setDeleteSlugConfirm("");
      await refreshWorkspace();
      const remaining = orgs.filter((o) => o.id !== activeOrg.id);
      if (remaining[0]) {
        setActiveOrgId(remaining[0].id);
      }
      setFeedback({ tone: "success", text: `Organization '${activeOrg.name}' deleted.` });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Failed to delete organization.",
      });
    } finally {
      setBusySection(null);
    }
  };

  const activeKeyCount = keysQuery.data?.filter((k) => !k.revoked_at).length ?? 0;
  const revokedKeyCount = keysQuery.data?.filter((k) => Boolean(k.revoked_at)).length ?? 0;

  return (
    <div data-slot="governance-page" className="space-y-6">
      <PageHeader
        title="Governance & Policy"
        subtitle="Configure data retention windows, internal network scanning rules, emergency controls, and platform health."
        meta={
          <>
            {activeOrg && (
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(activeOrg.id).then(() => {
                    setCopiedId(true);
                    window.setTimeout(() => setCopiedId(false), 1800);
                  });
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-edge bg-surface px-2.5 font-mono-tech text-xs text-ink-muted hover:border-edge-strong hover:text-ink cursor-pointer"
              >
                <span>ID: {activeOrg.id.slice(0, 8)}</span>
                {copiedId ? (
                  <Check className="size-3 text-accent-text" aria-hidden="true" />
                ) : (
                  <Copy className="size-3" aria-hidden="true" />
                )}
              </button>
            )}
            {activeOrg?.caller_role && <StatusBadge tone="neutral">{activeOrg.caller_role}</StatusBadge>}
          </>
        }
      />

      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}

      <div className="space-y-8 border-t border-edge pt-6 divide-y divide-edge">
        {/* Section 1: Tenant Boundaries */}
        <section className="grid grid-cols-1 gap-6 pb-8 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-1.5">
            <h2 className="text-base font-semibold text-ink">Policy &amp; Data Retention</h2>
            <p className="text-sm text-ink-subtle">
              Changes apply within the active organization boundary and are recorded in the audit
              log. Technical scope controls include RFC1918, loopback, and cloud metadata blocks.
            </p>
          </div>
          <Panel className="lg:col-span-8">
            <form onSubmit={(e) => void handleSaveOrgPolicy(e)} className="space-y-4">
              <Input
                id="gov-org-name"
                label="Organization Display Name"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                minLength={2}
                maxLength={200}
                required
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id="gov-retention"
                  type="number"
                  min={7}
                  max={3650}
                  label="Data Retention (Days)"
                  hint="Allowed window: 7 to 3650 days."
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(e.target.value)}
                  required
                />
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Internal Networks Guard (RFC1918)
                  </span>
                  <label className="flex h-10 cursor-pointer items-center justify-between rounded-md border border-edge-strong bg-surface-inset px-3 text-sm">
                    <span>Allow internal scanning</span>
                    <input
                      type="checkbox"
                      checked={internalScanAllowed}
                      onChange={(e) => setInternalScanAllowed(e.target.checked)}
                      className="size-4 accent-accent"
                    />
                  </label>
                  <p className="text-xs text-ink-subtle">
                    Blocked (RFC1918, loopback, metadata) unless deployment opt-in is enabled.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-1.5">
                  {[30, 90, 365, 730].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setRetentionDays(String(d))}
                      className="h-9 rounded-md border border-edge bg-surface-inset px-2.5 font-mono-tech text-xs text-ink-muted transition-[border-color,color] duration-150 hover:border-accent hover:text-ink cursor-pointer"
                    >
                      {d}d
                    </button>
                  ))}
                </div>
                <Button type="submit" disabled={busySection === "policy"}>
                  <Save className="size-4" aria-hidden="true" />
                  {busySection === "policy" ? "Saving..." : "Save Policy"}
                </Button>
              </div>
            </form>
          </Panel>
        </section>

        {/* Section 2: Emergency Safety & Deletion */}
        <section className="grid grid-cols-1 gap-6 py-8 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-1.5">
            <h2 className="text-base font-semibold text-ink">Emergency Control &amp; Lifecycle</h2>
            <p className="text-sm text-ink-subtle">
              Instant audited pause for all scanning queues, plus permanent organization deletion.
            </p>
          </div>
          <Panel className="lg:col-span-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-edge bg-surface-inset p-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-ink">Workspace Scan Control</p>
                  <ScanStateBadge paused={Boolean(activeOrg?.kill_switch_paused)} />
                </div>
                <p className="text-xs text-ink-subtle">
                  {activeOrg?.kill_switch_paused
                    ? "All scanning is paused until explicitly resumed with an audit reason."
                    : "Scanning is active. Only verified domains can be scanned."}
                </p>
              </div>
              <KillSwitchButton
                org={activeOrg}
                pauseLabel="Engage Kill Switch"
                resumeLabel="Resume scanning"
                onOpenDialog={() => setKillSwitchOpen(true)}
              />
            </div>

            <form
              onSubmit={(e) => void handleDeleteOrg(e)}
              className="space-y-3 rounded-md border border-danger-border bg-danger-soft p-4"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-danger-text"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-danger-text">
                    Delete Organization ({activeOrg?.slug})
                  </p>
                  <p className="text-xs text-ink-muted">
                    Requires <code className="font-mono-tech">org_owner</code> role and cannot be
                    invoked via API keys. Type{" "}
                    <code className="font-mono-tech font-semibold">{activeOrg?.slug}</code> to
                    confirm deletion.
                  </p>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  aria-label="Confirm organization slug for deletion"
                  placeholder={activeOrg?.slug ?? ""}
                  value={deleteSlugConfirm}
                  onChange={(e) => setDeleteSlugConfirm(e.target.value)}
                  className="h-10 flex-1 rounded-md border border-danger-border bg-surface px-3 font-mono-tech text-xs text-ink"
                />
                <Button
                  type="submit"
                  variant="danger"
                  disabled={
                    !activeOrg || deleteSlugConfirm !== activeOrg.slug || busySection === "delete"
                  }
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  Delete Organization
                </Button>
              </div>
            </form>
          </Panel>
        </section>

        {/* Section 3: System Health (Moved off Overview into Governance & Policy) */}
        <section id="system-health" className="grid grid-cols-1 gap-6 py-8 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-1.5">
            <h2 className="text-base font-semibold text-ink">System Health</h2>
            <p className="text-sm text-ink-subtle">
              Live database isolation (PostgreSQL RLS), Redis job broker, and workspace integration
              capacity.
            </p>
          </div>
          <Panel
            className="lg:col-span-8"
            title="Platform Readiness & Resources"
            action={
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  void readinessQuery.refetch();
                  void keysQuery.refetch();
                  void membersQuery.refetch();
                }}
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Check Health
              </Button>
            }
          >
            {readinessQuery.isLoading ? (
              <SkeletonRows rows={3} />
            ) : readinessQuery.isError ? (
              <Alert tone="error" onRetry={() => void readinessQuery.refetch()}>
                Unable to query system readiness right now.
              </Alert>
            ) : (
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border border-edge bg-surface-inset p-3.5">
                  <dt className="flex items-center justify-between font-mono-tech text-xs uppercase text-ink-subtle">
                    <span>PostgreSQL RLS</span>
                    <Database className="size-3.5" aria-hidden="true" />
                  </dt>
                  <dd className="mt-1.5 font-mono-tech text-sm font-semibold">
                    {readinessQuery.data?.checks.postgres ? (
                      <span className="text-success-text">Connected · Enforced</span>
                    ) : (
                      <span className="text-danger-text">Unavailable</span>
                    )}
                  </dd>
                </div>

                <div className="rounded-md border border-edge bg-surface-inset p-3.5">
                  <dt className="flex items-center justify-between font-mono-tech text-xs uppercase text-ink-subtle">
                    <span>Redis Broker</span>
                    <Server className="size-3.5" aria-hidden="true" />
                  </dt>
                  <dd className="mt-1.5 font-mono-tech text-sm font-semibold">
                    {readinessQuery.data?.checks.redis ? (
                      <span className="text-success-text">Ready</span>
                    ) : (
                      <span className="text-danger-text">Unavailable</span>
                    )}
                  </dd>
                </div>

                <div className="rounded-md border border-edge bg-surface-inset p-3.5">
                  <dt className="flex items-center justify-between font-mono-tech text-xs uppercase text-ink-subtle">
                    <span>Workspace Roster</span>
                    <Users className="size-3.5" aria-hidden="true" />
                  </dt>
                  <dd className="mt-1.5 font-mono-tech text-sm font-semibold text-ink">
                    {membersQuery.isLoading ? "Checking..." : `${membersQuery.data?.length ?? 0} Members`}
                  </dd>
                </div>

                <div className="rounded-md border border-edge bg-surface-inset p-3.5">
                  <dt className="flex items-center justify-between font-mono-tech text-xs uppercase text-ink-subtle">
                    <span>API Credentials</span>
                    <KeyRound className="size-3.5" aria-hidden="true" />
                  </dt>
                  <dd className="mt-1.5 font-mono-tech text-sm font-semibold text-ink">
                    {keysQuery.isLoading
                      ? "Checking..."
                      : `${activeKeyCount} Active · ${revokedKeyCount} Revoked`}
                  </dd>
                </div>
              </dl>
            )}
          </Panel>
        </section>

        {/* Section 4: Operator & Directory Records */}
        <section id="operator-profile" className="grid grid-cols-1 gap-6 pt-8 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-1.5">
            <h2 className="text-base font-semibold text-ink">Operator &amp; Directory Profiles</h2>
            <p className="text-sm text-ink-subtle">
              Update your operator display name or pre-register collaborator profiles before issuing
              RBAC invitations.
            </p>
          </div>
          <div className="lg:col-span-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            <Panel title="Active Operator Profile">
              <form onSubmit={(e) => void handleSaveOperator(e)} className="space-y-4">
                <Input
                  id="gov-operator-email"
                  label="Operator Identifier"
                  value={operator?.email ?? "operator@vultrix.local"}
                  disabled
                />
                <Input
                  id="gov-operator-name"
                  label="Operator Display Name"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  minLength={1}
                  maxLength={200}
                  required
                />
                <Button type="submit" variant="secondary" disabled={busySection === "operator"}>
                  {busySection === "operator" ? "Updating..." : "Update Operator Name"}
                </Button>
              </form>
            </Panel>

            <Panel title="Provision Collaborator Record">
              <form onSubmit={(e) => void handleCreateDirectoryUser(e)} className="space-y-4">
                <Input
                  id="gov-collab-email"
                  type="email"
                  label="Collaborator Email"
                  placeholder="analyst@northstar-sec.example"
                  value={collabEmail}
                  onChange={(e) => setCollabEmail(e.target.value)}
                  required
                />
                <Input
                  id="gov-collab-name"
                  label="Full Name"
                  placeholder="Hana Sato"
                  value={collabName}
                  onChange={(e) => setCollabName(e.target.value)}
                  required
                />
                <Button type="submit" variant="secondary" disabled={busySection === "collab"}>
                  <UserPlus className="size-4" aria-hidden="true" />
                  {busySection === "collab" ? "Provisioning..." : "Create Directory Profile"}
                </Button>
              </form>
            </Panel>
          </div>
        </section>
      </div>

      <KillSwitchDialog
        org={activeOrg}
        open={killSwitchOpen}
        onOpenChange={setKillSwitchOpen}
        onError={(msg) => {
          if (msg) setFeedback({ tone: "error", text: msg });
        }}
      />
    </div>
  );
}
