import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Search, Send, Shield, Trash2, Users } from "lucide-react";
import { apiRequest, ApiError, type Member } from "../../api/client";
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
} from "../../components/ui/Primitives";

const ASSIGNABLE_ROLES: Array<{ value: string; summary: string }> = [
  { value: "org_owner", summary: "Full control, deletion & role transfer" },
  { value: "security_admin", summary: "Policies, API keys, members & scans" },
  { value: "security_analyst", summary: "Scans, finding triage & reports" },
  { value: "developer", summary: "Inspect findings, annotate & fix" },
  { value: "viewer", summary: "Read-only posture & inventory" },
];

function initialsFor(member: Member): string {
  const source = member.full_name ?? member.email ?? "OP";
  const parts = source.trim().split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "VX";
}

export function MembersPage() {
  const { activeOrgId, orgs, operator } = useWorkspace();
  const qc = useQueryClient();
  const activeOrg = orgs.find((o) => o.id === activeOrgId);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("security_analyst");
  const [search, setSearch] = useState("");
  const [confirmTarget, setConfirmTarget] = useState<Member | null>(null);
  const [removing, setRemoving] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
    null
  );

  const { data: members, isLoading, error, refetch } = useQuery({
    queryKey: ["members", activeOrgId],
    enabled: Boolean(activeOrgId),
    queryFn: () => apiRequest<Member[]>(`/orgs/${activeOrgId}/members`),
  });

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest(`/orgs/${activeOrgId}/invitations`, {
        method: "POST",
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      setInviteEmail("");
      await qc.invalidateQueries({ queryKey: ["audit-logs", activeOrgId] });
      setFeedback({ tone: "success", text: "Invitation dispatched and audit-logged." });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Failed to invite user.",
      });
    }
  };

  const handleRoleChange = async (userId: string, role: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/orgs/${activeOrgId}/members/${userId}`, {
        method: "PATCH",
        body: JSON.stringify({ role }),
      });
      await qc.invalidateQueries({ queryKey: ["members", activeOrgId] });
      await qc.invalidateQueries({ queryKey: ["audit-logs", activeOrgId] });
      setFeedback({ tone: "success", text: "Member RBAC role updated." });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Role change denied.",
      });
    }
  };

  const handleRemoveMember = async () => {
    if (!confirmTarget) return;
    setFeedback(null);
    setRemoving(true);
    try {
      await apiRequest(`/orgs/${activeOrgId}/members/${confirmTarget.user_id}`, {
        method: "DELETE",
      });
      await qc.invalidateQueries({ queryKey: ["members", activeOrgId] });
      await qc.invalidateQueries({ queryKey: ["audit-logs", activeOrgId] });
      setFeedback({
        tone: "success",
        text: `Removed ${confirmTarget.email ?? confirmTarget.user_id} from workspace.`,
      });
      setConfirmTarget(null);
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof ApiError ? err.message : "Unable to remove member.",
      });
      setConfirmTarget(null);
    } finally {
      setRemoving(false);
    }
  };

  const filteredMembers = (members ?? []).filter((m) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      (m.full_name ?? "").toLowerCase().includes(q) ||
      (m.email ?? m.user_id).toLowerCase().includes(q) ||
      m.role.toLowerCase().includes(q)
    );
  });

  return (
    <div data-slot="members-page" className="space-y-6">
      <PageHeader
        title="Members & RBAC"
        subtitle="Manage organization access with least-privilege roles and owner guardrails."
        meta={activeOrg?.caller_role ? <Badge tone="neutral">{activeOrg.caller_role}</Badge> : undefined}
      />

      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}

      <Panel
        title="Invite Collaborator"
        description="Dispatch a scoped invitation token bound to an RBAC tier."
      >
        <form
          onSubmit={(e) => void handleInvite(e)}
          className="grid gap-4 md:grid-cols-[1fr_220px_auto] items-end"
        >
          <Input
            id="invite-email"
            type="email"
            label="Email Address"
            placeholder="analyst@northstar-sec.example"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            required
          />
          <Select
            id="invite-role"
            label="RBAC Role"
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value)}
          >
            {ASSIGNABLE_ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.value}
              </option>
            ))}
          </Select>
          <Button type="submit">
            <Send className="size-4" aria-hidden="true" />
            Send Invitation
          </Button>
        </form>
      </Panel>

      <Panel
        title="Organization Members"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-subtle"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filter workspace members"
                placeholder="Filter members or roles..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 w-48 sm:w-56 rounded-md border border-edge-strong bg-surface-inset ps-9 pe-3 text-xs text-ink placeholder:text-ink-subtle"
              />
            </div>
            <Badge tone="neutral">
              <Users className="size-3" aria-hidden="true" />
              {filteredMembers.length} shown
            </Badge>
          </div>
        }
      >
        {isLoading && <SkeletonRows rows={3} />}
        {error && (
          <Alert tone="error" onRetry={() => void refetch()}>
            {error instanceof ApiError ? error.message : "Unable to load members."}
          </Alert>
        )}
        {members && filteredMembers.length === 0 && (
          <EmptyState
            icon={Users}
            title={search.trim() ? "No members match filter" : "No workspace members yet"}
            description={
              search.trim()
                ? "Clear the search box to show all members."
                : "Invite an analyst, developer, or auditor above to delegate scoped workspace access."
            }
            action={
              search.trim() ? (
                <Button size="sm" variant="secondary" onClick={() => setSearch("")}>
                  Clear Filter
                </Button>
              ) : undefined
            }
          />
        )}
        {members && filteredMembers.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-edge font-mono-tech text-xs uppercase text-ink-subtle">
                <tr>
                  <th className="py-2.5 pe-4">Member</th>
                  <th className="py-2.5 pe-4">Email / ID</th>
                  <th className="py-2.5 pe-4">Assigned Role</th>
                  <th className="py-2.5 pe-4">Status</th>
                  <th className="py-2.5 text-end">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {filteredMembers.map((m) => {
                  const isCurrentOperator = operator?.id === m.user_id;
                  return (
                    <tr key={m.user_id} className="hover:bg-surface-inset/60">
                      <td className="py-3 pe-4">
                        <div className="flex items-center gap-2.5">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-edge-strong bg-surface-inset font-mono-tech text-xs font-semibold text-ink">
                            {initialsFor(m)}
                          </span>
                          <div>
                            <span className="font-semibold text-ink">{m.full_name ?? "—"}</span>
                            {isCurrentOperator && (
                              <span className="ms-2 font-mono-tech text-xs text-accent-text">
                                (YOU)
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pe-4 font-mono-tech text-xs text-ink-muted">
                        {m.email ?? m.user_id}
                      </td>
                      <td className="py-3 pe-4">
                        <div className="relative inline-flex items-center">
                          <Shield
                            className="pointer-events-none absolute start-2.5 size-3.5 text-ink-subtle"
                            aria-hidden="true"
                          />
                          <select
                            aria-label={`Role for ${m.email ?? m.user_id}`}
                            value={m.role}
                            onChange={(e) => void handleRoleChange(m.user_id, e.target.value)}
                            className="h-9 appearance-none rounded-md border border-edge-strong bg-surface-inset ps-8 pe-8 font-mono-tech text-xs text-ink"
                          >
                            {ASSIGNABLE_ROLES.map((r) => (
                              <option key={r.value} value={r.value}>
                                {r.value}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="pointer-events-none absolute end-2.5 size-3.5 text-ink-subtle"
                            aria-hidden="true"
                          />
                        </div>
                      </td>
                      <td className="py-3 pe-4">
                        <Badge tone="neutral" dot>
                          {m.status}
                        </Badge>
                      </td>
                      <td className="py-3 text-end">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove ${m.email ?? m.user_id}`}
                          onClick={() => setConfirmTarget(m)}
                          className="text-danger-text hover:bg-danger-soft"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          Remove
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-edge pt-4 sm:grid-cols-3 lg:grid-cols-5 text-xs">
          {ASSIGNABLE_ROLES.map((r) => (
            <div key={r.value}>
              <dt className="font-mono-tech font-semibold text-ink">{r.value}</dt>
              <dd className="mt-0.5 text-ink-subtle leading-snug">{r.summary}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onOpenChange={(open) => {
          if (!open) setConfirmTarget(null);
        }}
        title="Remove Workspace Member"
        description={`Remove ${confirmTarget?.email ?? confirmTarget?.user_id ?? "this user"} from ${activeOrg?.name ?? "workspace"}? This immediately revokes their organization role.`}
        confirmLabel="Remove Member"
        busy={removing}
        onConfirm={handleRemoveMember}
      />
    </div>
  );
}
