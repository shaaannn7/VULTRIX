import React, { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Download, FileSearch, RefreshCw, Search } from "lucide-react";
import {
  apiRequest,
  ApiError,
  type AuditLogEntry,
  type PaginatedAuditLogs,
} from "../../api/client";
import { useWorkspace } from "../../app/WorkspaceContext";
import {
  Alert,
  Button,
  EmptyState,
  PageHeader,
  Panel,
  SkeletonRows,
  StatusBadge,
} from "../../components/ui/Primitives";

function outcomeTone(outcome: string): "success" | "warning" | "danger" | "neutral" {
  if (outcome === "success") return "success";
  if (outcome === "denied") return "warning";
  if (outcome === "failure" || outcome === "error") return "danger";
  return "neutral";
}

export function AuditLogsPage() {
  const { activeOrgId, orgs } = useWorkspace();
  const activeOrg = orgs.find((o) => o.id === activeOrgId);
  const [search, setSearch] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [extraPages, setExtraPages] = useState<AuditLogEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["audit-logs", activeOrgId],
    enabled: Boolean(activeOrgId),
    queryFn: () => apiRequest<PaginatedAuditLogs>(`/orgs/${activeOrgId}/audit-logs?limit=50`),
  });

  useEffect(() => {
    setExtraPages([]);
    setExpandedId(null);
    setNextCursor(data?.has_more ? data.next_cursor : null);
  }, [activeOrgId, data]);

  const handleLoadMore = async () => {
    if (!activeOrgId || !nextCursor) return;
    setLoadingMore(true);
    try {
      const next = await apiRequest<PaginatedAuditLogs>(
        `/orgs/${activeOrgId}/audit-logs?limit=50&cursor=${encodeURIComponent(nextCursor)}`
      );
      setExtraPages((prev) => [...prev, ...next.items]);
      setNextCursor(next.has_more ? next.next_cursor : null);
    } finally {
      setLoadingMore(false);
    }
  };

  const allItems = [...(data?.items ?? []), ...extraPages];
  const filteredItems = allItems.filter((row) => {
    if (outcomeFilter !== "all" && row.outcome !== outcomeFilter) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      row.action.toLowerCase().includes(q) ||
      row.resource_type.toLowerCase().includes(q) ||
      (row.actor_user_id ?? "").toLowerCase().includes(q) ||
      row.actor_type.toLowerCase().includes(q)
    );
  });

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(filteredItems, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vultrix-audit-${activeOrg?.slug ?? "workspace"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasFilters = Boolean(search.trim()) || outcomeFilter !== "all";

  return (
    <div data-slot="audit-logs-page" className="space-y-6">
      <PageHeader
        title="Audit Log"
        subtitle="Immutable record of workspace policy updates, access changes, key lifecycle, and scan controls."
        actions={
          <>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!filteredItems.length}
              onClick={handleExportJson}
            >
              <Download className="size-3.5" aria-hidden="true" />
              Export JSON
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => void refetch()}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Refresh
            </Button>
          </>
        }
      />

      <Panel
        title="Security & Governance Trail"
        description={`Showing ${filteredItems.length} event${filteredItems.length === 1 ? "" : "s"}. Select a row to inspect event metadata and payload.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filter audit events"
                placeholder="Filter action or resource..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 w-56 sm:w-64 rounded-md border border-edge-strong bg-surface-inset ps-9 pe-3 text-xs text-ink placeholder:text-ink-subtle"
              />
            </div>
            <div className="relative">
              <select
                aria-label="Filter by outcome"
                value={outcomeFilter}
                onChange={(e) => setOutcomeFilter(e.target.value)}
                className="h-10 appearance-none rounded-md border border-edge-strong bg-surface-inset ps-3 pe-8 font-mono-tech text-xs text-ink"
              >
                <option value="all">All outcomes</option>
                <option value="success">success</option>
                <option value="denied">denied</option>
                <option value="failure">failure</option>
              </select>
              <ChevronDown
                className="pointer-events-none absolute end-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle"
                aria-hidden="true"
              />
            </div>
          </div>
        }
      >
        {isLoading && <SkeletonRows rows={5} />}
        {error && (
          <Alert tone="error" onRetry={() => void refetch()}>
            {error instanceof ApiError ? error.message : "Permission denied or unavailable."}
          </Alert>
        )}
        {data && !filteredItems.length && (
          <EmptyState
            icon={FileSearch}
            title="No audit events match the active query"
            description={
              hasFilters
                ? "Clear the search filter or outcome selector to inspect all recorded governance events."
                : "Actions such as workspace creation, role changes, and key provisioning appear here automatically."
            }
            action={
              hasFilters ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSearch("");
                    setOutcomeFilter("all");
                  }}
                >
                  Reset Filters
                </Button>
              ) : undefined
            }
          />
        )}
        {data && filteredItems.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-edge font-mono-tech text-xs uppercase text-ink-subtle">
                <tr>
                  <th className="py-2.5 pe-3 w-10">
                    <span className="sr-only">Expand</span>
                  </th>
                  <th className="py-2.5 pe-4">Timestamp</th>
                  <th className="py-2.5 pe-4">Action</th>
                  <th className="py-2.5 pe-4">Resource</th>
                  <th className="py-2.5 pe-4">Outcome</th>
                  <th className="py-2.5">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {filteredItems.map((row) => {
                  const isOpen = expandedId === row.id;
                  return (
                    <React.Fragment key={row.id}>
                      <tr className="hover:bg-surface-inset/60">
                        <td className="py-2.5 pe-3">
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-label={`Inspect event ${row.action}`}
                            onClick={() => setExpandedId(isOpen ? null : row.id)}
                            className="flex size-10 items-center justify-center rounded-md text-ink-subtle hover:bg-surface-elevated hover:text-ink cursor-pointer"
                          >
                            {isOpen ? (
                              <ChevronDown className="size-4" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="size-4" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                        <td className="py-2.5 pe-4 font-mono-tech text-xs text-ink-subtle whitespace-nowrap">
                          {new Date(row.created_at).toLocaleString()}
                        </td>
                        <td className="py-2.5 pe-4 font-mono-tech text-xs font-semibold text-ink">
                          {row.action}
                        </td>
                        <td className="py-2.5 pe-4 font-mono-tech text-xs text-ink-muted">
                          {row.resource_type}
                        </td>
                        <td className="py-2.5 pe-4">
                          <StatusBadge tone={outcomeTone(row.outcome)}>{row.outcome}</StatusBadge>
                        </td>
                        <td className="py-2.5 font-mono-tech text-xs text-ink-muted">
                          {row.actor_user_id ?? row.actor_type}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-surface-inset">
                          <td colSpan={6} className="p-4">
                            <div className="grid gap-3 sm:grid-cols-3 text-xs mb-3">
                              <div>
                                <span className="font-mono-tech text-xs uppercase text-ink-subtle">
                                  Event ID
                                </span>
                                <p className="font-mono-tech text-ink break-all">{row.id}</p>
                              </div>
                              <div>
                                <span className="font-mono-tech text-xs uppercase text-ink-subtle">
                                  Resource ID
                                </span>
                                <p className="font-mono-tech text-ink break-all">
                                  {row.resource_id ?? "—"}
                                </p>
                              </div>
                              <div>
                                <span className="font-mono-tech text-xs uppercase text-ink-subtle">
                                  Client IP
                                </span>
                                <p className="font-mono-tech text-ink">
                                  {row.ip_address ?? "local"}
                                </p>
                              </div>
                            </div>
                            <pre className="overflow-x-auto rounded-md border border-edge bg-canvas p-3 font-mono-tech text-xs text-ink-muted">
                              {JSON.stringify(row.details_json, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>

            {nextCursor && (
              <div className="mt-4 flex justify-center">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                >
                  {loadingMore ? "Loading..." : "Load More Events"}
                </Button>
              </div>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}
