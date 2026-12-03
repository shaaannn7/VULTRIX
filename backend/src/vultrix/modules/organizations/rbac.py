"""Server-side RBAC permission matrix aligned with docs/security/rbac-matrix.md."""

from __future__ import annotations

from enum import StrEnum


class Role(StrEnum):
    SUPER_ADMIN = "super_admin"
    ORG_OWNER = "org_owner"
    SECURITY_ADMIN = "security_admin"
    SECURITY_ANALYST = "security_analyst"
    DEVELOPER = "developer"
    VIEWER = "viewer"


ORG_ROLES: frozenset[Role] = frozenset(
    {
        Role.ORG_OWNER,
        Role.SECURITY_ADMIN,
        Role.SECURITY_ANALYST,
        Role.DEVELOPER,
        Role.VIEWER,
    }
)


class Permission(StrEnum):
    # Platform (SaaS super_admin only)
    PLATFORM_ORGS_MANAGE = "platform:orgs:provision_suspend"
    PLATFORM_QUOTAS_MANAGE = "platform:quotas:configure"
    PLATFORM_KILL_SWITCH = "platform:kill_switch:toggle"
    PLATFORM_INTEL_MANAGE = "platform:intel:manage_sync"
    PLATFORM_AUDIT_READ = "platform:audit:read"

    # Organization
    ORG_READ = "org:read"
    ORG_UPDATE_SETTINGS = "org:update_settings_retention"
    ORG_BRANDING_MANAGE = "org:branding:manage"
    ORG_DATA_EXPORT = "org:data:export"
    ORG_DELETE = "org:delete"
    ORG_KILL_SWITCH = "org:kill_switch:toggle"

    # Members, API keys, Audit
    MEMBERS_READ = "members:read"
    MEMBERS_INVITE_REMOVE = "members:invite_remove"
    MEMBERS_ASSIGN_ROLE = "members:assign_role"
    API_KEYS_READ = "api_keys:read"
    API_KEYS_MANAGE = "api_keys:create_revoke"
    AUDIT_LOGS_READ = "audit_logs:read"

    # Scope & Assets (Phase 2)
    DOMAINS_READ = "domains:read"
    DOMAINS_MANAGE = "domains:register_verify_delete"
    ASSETS_READ = "assets:read"
    ASSETS_UPDATE = "assets:update_criticality_tags"
    ASSETS_LIFECYCLE = "assets:lifecycle_override"

    # Scanning (Phase 2-3)
    SCAN_PROFILES_READ = "scan_profiles:read"
    SCAN_PROFILES_MANAGE = "scan_profiles:manage"
    SCANS_READ = "scans:read"
    SCANS_RUN_STANDARD = "scans:run_passive_standard"
    SCANS_RUN_INTRUSIVE = "scans:run_intrusive"
    SCANS_CANCEL = "scans:cancel"
    SCAN_SCHEDULES_MANAGE = "scan_schedules:manage"
    SCANS_RAW_READ = "scans:raw_artifacts:read"

    # Findings & Risk (Phase 4)
    FINDINGS_READ = "findings:read"
    FINDINGS_COMMENT = "findings:comment"
    FINDINGS_REMEDIATE = "findings:transition_remediation"
    FINDINGS_TRIAGE = "findings:transition_triage"
    FINDINGS_VERIFY_FIXED = "findings:verify_fixed_rescan"
    RISK_WEIGHTS_MANAGE = "risk_weights:configure"
    SAVED_VIEWS_SHARED = "saved_views:manage_shared"

    # AI (Phase 6)
    AI_POLICY_MANAGE = "ai:policy_provider:configure"
    AI_ENRICH_TRIGGER = "ai:enrichment:trigger"
    AI_ENRICH_READ = "ai:enrichment:read"

    # Reports & Notifications (Phase 5)
    REPORTS_READ = "reports:read_download"
    REPORTS_GENERATE = "reports:generate"
    NOTIFICATIONS_MANAGE = "notifications:manage"


# Permissions permanently forbidden via non-interactive API keys (interactive MFA session required).
API_KEY_DISALLOWED_PERMISSIONS: frozenset[Permission] = frozenset(
    {
        Permission.ORG_DELETE,
        Permission.MEMBERS_ASSIGN_ROLE,
        Permission.API_KEYS_MANAGE,
    }
)


_VIEWER_PERMS: frozenset[Permission] = frozenset(
    {
        Permission.ORG_READ,
        Permission.DOMAINS_READ,
        Permission.ASSETS_READ,
        Permission.SCAN_PROFILES_READ,
        Permission.SCANS_READ,
        Permission.FINDINGS_READ,
        Permission.AI_ENRICH_READ,
        Permission.REPORTS_READ,
    }
)

_DEVELOPER_PERMS: frozenset[Permission] = _VIEWER_PERMS | frozenset(
    {
        Permission.FINDINGS_COMMENT,
        Permission.FINDINGS_REMEDIATE,
        Permission.AI_ENRICH_TRIGGER,
    }
)

_ANALYST_PERMS: frozenset[Permission] = _DEVELOPER_PERMS | frozenset(
    {
        Permission.MEMBERS_READ,
        Permission.API_KEYS_READ,
        Permission.ASSETS_UPDATE,
        Permission.ASSETS_LIFECYCLE,
        Permission.SCANS_RUN_STANDARD,
        Permission.SCANS_CANCEL,
        Permission.SCAN_SCHEDULES_MANAGE,
        Permission.SCANS_RAW_READ,
        Permission.FINDINGS_TRIAGE,
        Permission.FINDINGS_VERIFY_FIXED,
        Permission.SAVED_VIEWS_SHARED,
        Permission.REPORTS_GENERATE,
    }
)

_SECURITY_ADMIN_PERMS: frozenset[Permission] = _ANALYST_PERMS | frozenset(
    {
        Permission.ORG_BRANDING_MANAGE,
        Permission.ORG_KILL_SWITCH,
        Permission.MEMBERS_INVITE_REMOVE,
        Permission.MEMBERS_ASSIGN_ROLE,
        Permission.API_KEYS_MANAGE,
        Permission.AUDIT_LOGS_READ,
        Permission.DOMAINS_MANAGE,
        Permission.SCAN_PROFILES_MANAGE,
        Permission.SCANS_RUN_INTRUSIVE,
        Permission.RISK_WEIGHTS_MANAGE,
        Permission.AI_POLICY_MANAGE,
        Permission.NOTIFICATIONS_MANAGE,
    }
)

_ORG_OWNER_PERMS: frozenset[Permission] = _SECURITY_ADMIN_PERMS | frozenset(
    {
        Permission.ORG_UPDATE_SETTINGS,
        Permission.ORG_DATA_EXPORT,
        Permission.ORG_DELETE,
    }
)

_SUPER_ADMIN_PERMS: frozenset[Permission] = frozenset(
    {
        Permission.PLATFORM_ORGS_MANAGE,
        Permission.PLATFORM_QUOTAS_MANAGE,
        Permission.PLATFORM_KILL_SWITCH,
        Permission.PLATFORM_INTEL_MANAGE,
        Permission.PLATFORM_AUDIT_READ,
    }
)

ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    Role.SUPER_ADMIN: _SUPER_ADMIN_PERMS,
    Role.ORG_OWNER: _ORG_OWNER_PERMS,
    Role.SECURITY_ADMIN: _SECURITY_ADMIN_PERMS,
    Role.SECURITY_ANALYST: _ANALYST_PERMS,
    Role.DEVELOPER: _DEVELOPER_PERMS,
    Role.VIEWER: _VIEWER_PERMS,
}


def effective_permissions(
    role: Role, *, api_key_scopes: frozenset[str] | None = None
) -> frozenset[Permission]:
    """Compute effective permissions, intersecting with API key scopes if key-authenticated."""
    base = ROLE_PERMISSIONS[role]
    if api_key_scopes is None:
        return base
    allowed_by_key = {p for p in base if p.value in api_key_scopes}
    return frozenset(allowed_by_key - API_KEY_DISALLOWED_PERMISSIONS)


def has_permission(
    role: Role,
    permission: Permission,
    *,
    api_key_scopes: frozenset[str] | None = None,
) -> bool:
    """Return whether `role` (bounded by optional API key scopes) holds `permission`."""
    return permission in effective_permissions(role, api_key_scopes=api_key_scopes)


def can_manage_target_role(actor_role: Role, target_role: Role) -> bool:
    """Only org_owner can assign/modify org_owner; security_admin manages non-owner org roles."""
    if target_role == Role.SUPER_ADMIN:
        return False
    if actor_role == Role.ORG_OWNER:
        return target_role in ORG_ROLES
    if actor_role == Role.SECURITY_ADMIN:
        return target_role in (ORG_ROLES - {Role.ORG_OWNER})
    return False
