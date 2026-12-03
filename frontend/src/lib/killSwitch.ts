import { apiRequest, type AuditLogEntry, type Member, type Organization, type UserProfile } from "../api/client";

export interface KillSwitchMetadata {
  paused: boolean;
  reason: string;
  actorLabel: string;
  timestamp: string;
}

const STORAGE_PREFIX = "vultrix_kill_switch_meta_";

/**
 * Return whether the active role holds `org:kill_switch:toggle` per backend RBAC.
 */
export function canToggleKillSwitch(role?: string | null): boolean {
  return role === "org_owner" || role === "security_admin";
}

/**
 * Return whether the active role holds `risk_weights:configure` per backend RBAC.
 */
export function canManageRiskWeights(role?: string | null): boolean {
  return role === "org_owner" || role === "security_admin";
}

/**
 * Read persisted client metadata for the latest kill-switch transition on this org.
 */
export function readKillSwitchMeta(orgId?: string | null): KillSwitchMetadata | null {
  if (!orgId) return null;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${orgId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as KillSwitchMetadata;
    return parsed && typeof parsed.reason === "string" ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Store kill-switch transition metadata locally until backend kill-switch payload adds reason storage.
 */
export function writeKillSwitchMeta(orgId: string, meta: KillSwitchMetadata): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${orgId}`, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors in restricted browser contexts.
  }
}

/**
 * Resolve human-readable actor label from org members or active operator profile.
 */
export function resolveActorLabel(
  userId: string | null | undefined,
  members: Member[] | undefined,
  operator: UserProfile | null
): string {
  if (userId) {
    const member = members?.find((m) => m.user_id === userId);
    if (member) {
      return member.full_name ?? member.email ?? userId;
    }
    if (operator && operator.id === userId) {
      return operator.full_name || operator.email;
    }
    return userId.slice(0, 8);
  }
  return operator?.full_name || operator?.email || "Workspace Operator";
}

/**
 * Combine server audit log timestamp/actor with locally entered reason when paused.
 */
export function resolvePausedBannerInfo({
  org,
  auditItems,
  members,
  operator,
}: {
  org: Organization;
  auditItems?: AuditLogEntry[];
  members?: Member[];
  operator: UserProfile | null;
}): KillSwitchMetadata {
  const localMeta = readKillSwitchMeta(org.id);
  const serverEvent = auditItems?.find(
    (ev) => ev.action === "organizations.kill_switch.toggled" && ev.details_json?.paused === true
  );

  const actorLabel = serverEvent
    ? resolveActorLabel(serverEvent.actor_user_id, members, operator)
    : localMeta?.paused
      ? localMeta.actorLabel
      : (operator?.full_name ?? "Workspace Operator");

  const timestamp = serverEvent
    ? serverEvent.created_at
    : localMeta?.paused
      ? localMeta.timestamp
      : org.created_at;

  const reason =
    localMeta?.paused && localMeta.reason.trim()
      ? localMeta.reason.trim()
      : "No pause reason recorded in this browser session (backend stores boolean toggle state in Phase 1).";

  return { paused: true, reason, actorLabel, timestamp };
}

/**
 * Toggle workspace scanning pause state via Phase 1 API endpoint.
 */
export async function toggleOrgKillSwitch(orgId: string, paused: boolean): Promise<Organization> {
  return apiRequest<Organization>(`/orgs/${orgId}/kill-switch`, {
    method: "POST",
    body: JSON.stringify({ paused }),
  });
}
