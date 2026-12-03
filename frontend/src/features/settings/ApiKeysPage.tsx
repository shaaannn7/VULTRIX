import React, { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, ShieldOff, Terminal } from "lucide-react";
import { apiRequest, ApiError, type ApiKey, type ApiKeyCreateResponse } from "../../api/client";
import { useWorkspace } from "../../app/WorkspaceContext";
import {
  Alert,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  Input,
  PageHeader,
  Panel,
  Select,
  SkeletonRows,
  StatusBadge,
} from "../../components/ui/Primitives";
import { cn } from "../../lib/cn";

const AVAILABLE_SCOPES: Array<{ id: string; desc: string }> = [
  { id: "org:read", desc: "Read org posture & metadata" },
  { id: "domains:read", desc: "Read verified root domains" },
  { id: "assets:read", desc: "Read normalized inventory" },
  { id: "scans:read", desc: "Read scan runs & logs" },
  { id: "scans:run_passive_standard", desc: "Trigger passive/standard scans" },
  { id: "findings:read", desc: "Read normalized findings" },
  { id: "reports:read_download", desc: "Download generated reports" },
];

const SCOPE_PRESETS: Array<{ label: string; scopes: string[] }> = [
  { label: "Read-Only Audit", scopes: ["org:read", "findings:read", "reports:read_download"] },
  {
    label: "CI Passive Scanner",
    scopes: ["org:read", "domains:read", "scans:read", "scans:run_passive_standard", "findings:read"],
  },
  { label: "All Scopes", scopes: AVAILABLE_SCOPES.map((s) => s.id) },
];

type StatusFilter = "all" | "active" | "revoked";

function daysUntil(isoDate: string): number {
  const diffMs = new Date(isoDate).getTime() - Date.now();
  return Math.max(0, Math.ceil(diffMs / 86_400_000));
}

export function ApiKeysPage() {
  const { activeOrgId } = useWorkspace();
  const qc = useQueryClient();
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState("");
  const [expiresInDays, setExpiresInDays] = useState("90");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["org:read", "findings:read"]);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copiedMode, setCopiedMode] = useState<"key" | "curl" | null>(null);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [confirmTarget, setConfirmTarget] = useState<ApiKey | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: keys, isLoading, error: loadError, refetch } = useQuery({
    queryKey: ["api-keys", activeOrgId],
    enabled: Boolean(activeOrgId),
    queryFn: () => apiRequest<ApiKey[]>(`/orgs/${activeOrgId}/api-keys`),
  });

  const toggleScope = (scope: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const copyValue = async (text: string, mode: "key" | "curl") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      setCopiedMode(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreatedSecret(null);
    setCopiedMode(null);
    try {
      const created = await apiRequest<ApiKeyCreateResponse>(`/orgs/${activeOrgId}/api-keys`, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          scopes: selectedScopes,
          expires_in_days: Number(expiresInDays),
        }),
      });
      setCreatedSecret(created.plaintext_key);
      setName("");
      await qc.invalidateQueries({ queryKey: ["api-keys", activeOrgId] });
      await qc.invalidateQueries({ queryKey: ["audit-logs", activeOrgId] });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create API key.");
    }
  };

  const handleRevoke = async () => {
    if (!confirmTarget) return;
    setError(null);
    setRevoking(true);
    try {
      await apiRequest(`/orgs/${activeOrgId}/api-keys/${confirmTarget.id}`, {
        method: "DELETE",
      });
      await qc.invalidateQueries({ queryKey: ["api-keys", activeOrgId] });
      await qc.invalidateQueries({ queryKey: ["audit-logs", activeOrgId] });
      setConfirmTarget(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to revoke API key.");
      setConfirmTarget(null);
    } finally {
      setRevoking(false);
    }
  };

  const filteredKeys = (keys ?? []).filter((k) => {
    if (filter === "active") return !k.revoked_at;
    if (filter === "revoked") return Boolean(k.revoked_at);
    return true;
  });

  const sampleCurl = createdSecret
    ? `curl -H "X-API-Key: ${createdSecret}" http://localhost:8000/api/v1/orgs/${activeOrgId ?? ""}`
    : "";

  return (
    <div data-slot="api-keys-page" className="space-y-6">
      <PageHeader
        title="Scoped API Keys"
        subtitle="Create tenant-scoped credentials intersected with your RBAC role for CI and automation."
        meta={
          <StatusBadge tone="neutral" icon={KeyRound}>
            {(keys ?? []).filter((k) => !k.revoked_at).length} Active
          </StatusBadge>
        }
      />

      {error && <Alert tone="error">{error}</Alert>}
      {loadError && (
        <Alert tone="error" onRetry={() => void refetch()}>
          {loadError instanceof ApiError ? loadError.message : "Unable to load workspace API keys."}
        </Alert>
      )}

      {createdSecret && (
        <section
          role="status"
          aria-live="polite"
          className="rounded-lg border border-accent-border bg-accent-soft p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-semibold text-accent-text">
              <KeyRound className="size-4" aria-hidden="true" />
              One-Time Secret Vault — Copy Now
            </span>
            <Badge tone="warning">SHOWN ONCE</Badge>
          </div>
          <p className="text-xs text-ink-muted">
            Store this credential in your CI secret store. Plaintext tokens are hashed at rest and
            cannot be displayed again.
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded-md border border-edge-strong bg-surface-inset px-3.5 py-2.5 font-mono-tech text-xs font-semibold text-ink">
              {createdSecret}
            </code>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => void copyValue(createdSecret, "key")}
            >
              {copiedMode === "key" ? (
                <>
                  <Check className="size-4" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-4" aria-hidden="true" />
                  Copy Key
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => void copyValue(sampleCurl, "curl")}
            >
              {copiedMode === "curl" ? (
                <>
                  <Check className="size-4" aria-hidden="true" />
                  cURL Copied
                </>
              ) : (
                <>
                  <Terminal className="size-4" aria-hidden="true" />
                  Copy cURL
                </>
              )}
            </Button>
          </div>
        </section>
      )}

      <Panel
        title="Provision API Key"
        description="Keys are scoped to one organization and cannot invoke tenant deletion."
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                ref={nameInputRef}
                id="api-key-name"
                label="Key Name"
                placeholder="GitHub Actions Release Gate"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <Select
              id="api-key-ttl"
              label="Expiration Window"
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(e.target.value)}
            >
              <option value="30">30 days</option>
              <option value="90">90 days (Recommended)</option>
              <option value="180">180 days</option>
              <option value="365">365 days</option>
            </Select>
          </div>

          <fieldset className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Allowed Scopes ({selectedScopes.length} selected)
              </legend>
              <div className="flex flex-wrap items-center gap-1.5">
                {SCOPE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setSelectedScopes(preset.scopes)}
                    className="h-8 rounded-sm border border-edge bg-surface-inset px-2.5 font-mono-tech text-xs text-ink-muted hover:border-edge-strong hover:text-ink cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {AVAILABLE_SCOPES.map((s) => {
                const checked = selectedScopes.includes(s.id);
                return (
                  <label
                    key={s.id}
                    className={cn(
                      "flex cursor-pointer items-start gap-2.5 rounded-md border p-3 text-xs transition-[border-color] duration-150",
                      checked
                        ? "border-accent-border bg-accent-soft"
                        : "border-edge bg-surface-inset hover:border-edge-strong"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleScope(s.id)}
                      className="mt-0.5 size-3.5 accent-accent"
                    />
                    <span className="min-w-0">
                      <span className="block font-mono-tech font-semibold text-ink">{s.id}</span>
                      <span className="block text-xs text-ink-subtle">{s.desc}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex justify-end">
            <Button type="submit" variant="secondary" disabled={selectedScopes.length === 0}>
              <KeyRound className="size-4" aria-hidden="true" />
              Create API Key
            </Button>
          </div>
        </form>
      </Panel>

      <Panel
        title="Active & Revoked Keys"
        action={
          <div className="inline-flex rounded-md border border-edge bg-surface-inset p-0.5">
            {(["all", "active", "revoked"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={cn(
                  "h-8 rounded-sm px-2.5 font-mono-tech text-xs capitalize transition-none cursor-pointer",
                  filter === tab
                    ? "bg-surface font-semibold text-ink"
                    : "text-ink-subtle hover:text-ink"
                )}
              >
                {tab}
              </button>
            ))}
          </div>
        }
      >
        {isLoading ? (
          <SkeletonRows rows={3} />
        ) : loadError ? null : !filteredKeys.length ? (
          <EmptyState
            icon={KeyRound}
            title={`No ${filter === "all" ? "" : `${filter} `}API keys found`}
            description="Create a scoped key above to integrate CI pipelines or external scanners with this tenant."
            action={
              filter !== "all" ? (
                <Button size="sm" variant="secondary" onClick={() => setFilter("all")}>
                  Show All Keys
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => nameInputRef.current?.focus()}>
                  Focus Key Name
                </Button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-edge font-mono-tech text-xs uppercase text-ink-subtle">
                <tr>
                  <th className="py-2.5 pe-4">Name</th>
                  <th className="py-2.5 pe-4">Prefix</th>
                  <th className="py-2.5 pe-4">Scopes</th>
                  <th className="py-2.5 pe-4">Last Used</th>
                  <th className="py-2.5 pe-4">Expires</th>
                  <th className="py-2.5 pe-4">Status</th>
                  <th className="py-2.5 text-end">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {filteredKeys.map((k) => {
                  const daysLeft = daysUntil(k.expires_at);
                  return (
                    <tr key={k.id} className="hover:bg-surface-inset/60">
                      <td className="py-3 pe-4 font-semibold text-ink">{k.name}</td>
                      <td className="py-3 pe-4 font-mono-tech text-xs text-ink-muted">
                        vlt_live_{k.key_prefix}_***
                      </td>
                      <td className="py-3 pe-4">
                        <div className="flex flex-wrap gap-1">
                          {k.scopes.map((sc) => (
                            <Badge key={sc} tone="neutral">
                              {sc}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 pe-4 font-mono-tech text-xs text-ink-subtle">
                        {k.last_used_at ? new Date(k.last_used_at).toLocaleDateString() : "Never"}
                      </td>
                      <td className="py-3 pe-4 font-mono-tech text-xs text-ink-subtle">
                        {daysLeft}d remaining
                      </td>
                      <td className="py-3 pe-4">
                        {k.revoked_at ? (
                          <StatusBadge tone="danger">Revoked</StatusBadge>
                        ) : (
                          <StatusBadge tone="success" dot>
                            Active
                          </StatusBadge>
                        )}
                      </td>
                      <td className="py-3 text-end">
                        {!k.revoked_at && (
                          <Button variant="danger" size="sm" onClick={() => setConfirmTarget(k)}>
                            <ShieldOff className="size-3.5" aria-hidden="true" />
                            Revoke
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onOpenChange={(open) => {
          if (!open) setConfirmTarget(null);
        }}
        title="Revoke Scoped API Key"
        description={`Immediately revoke key '${confirmTarget?.name ?? ""}' (vlt_live_${confirmTarget?.key_prefix ?? ""}_***)? Existing clients using this secret will receive 401 Unauthorized.`}
        confirmLabel="Revoke Key"
        busy={revoking}
        onConfirm={handleRevoke}
      />
    </div>
  );
}
