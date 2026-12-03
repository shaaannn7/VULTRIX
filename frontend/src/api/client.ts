export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  instance?: string;
  request_id?: string;
}

export class ApiError extends Error {
  status: number;
  problem?: ProblemDetails;

  constructor(message: string, status: number, problem?: ProblemDetails) {
    super(message);
    this.status = status;
    this.problem = problem;
  }
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  is_super_admin: boolean;
  status: string;
  created_at: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  status: string;
  retention_days: number;
  internal_scan_allowed: boolean;
  ai_enabled: boolean;
  risk_weights_json?: Record<string, number>;
  branding_json?: Record<string, unknown>;
  max_concurrent_scans: number;
  kill_switch_paused: boolean;
  created_at: string;
  caller_role?: string | null;
}

export interface Member {
  user_id: string;
  email: string | null;
  full_name: string | null;
  role: string;
  status: string;
  created_at: string;
}

export interface InvitationResponse {
  id: string;
  org_id: string;
  email: string;
  role: string;
  expires_at: string;
  accepted_at: string | null;
  created_at: string;
}

export interface ApiKey {
  id: string;
  org_id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  expires_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface ApiKeyCreateResponse extends ApiKey {
  plaintext_key: string;
}

export interface AuditLogEntry {
  id: string;
  org_id: string | null;
  actor_user_id: string | null;
  actor_api_key_id?: string | null;
  actor_type: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  ip_address: string | null;
  outcome: string;
  details_json: Record<string, unknown>;
  created_at: string;
}

export interface PaginatedAuditLogs {
  items: AuditLogEntry[];
  next_cursor: string | null;
  has_more: boolean;
}

export interface ReadinessStatus {
  status: string;
  checks: {
    postgres: boolean;
    redis: boolean;
  };
}

const API_BASE = import.meta.env.VITE_API_BASE ?? "/api/v1";

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const { headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  if (!reqHeaders.has("Content-Type") && rest.body) {
    reqHeaders.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, { ...rest, headers: reqHeaders });
  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as unknown) : null;

  if (!res.ok) {
    const prob = parsed as ProblemDetails | null;
    throw new ApiError(
      prob?.detail ?? prob?.title ?? `Request failed (${res.status})`,
      res.status,
      prob ?? undefined
    );
  }
  return parsed as T;
}

export async function fetchReadiness(): Promise<ReadinessStatus> {
  const res = await fetch("/health/ready");
  const text = await res.text();
  const parsed = text ? (JSON.parse(text) as ReadinessStatus) : null;
  if (!parsed || typeof parsed !== "object" || !("checks" in parsed)) {
    throw new ApiError(`Health check failed (${res.status})`, res.status);
  }
  return parsed;
}
