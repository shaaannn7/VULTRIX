"""Unit tests verifying server-side RBAC permission matrix and API key scope intersection."""

from __future__ import annotations

import pytest

from vultrix.modules.organizations.rbac import (
    API_KEY_DISALLOWED_PERMISSIONS,
    Permission,
    Role,
    can_manage_target_role,
    effective_permissions,
    has_permission,
)

pytestmark = pytest.mark.unit


def test_super_admin_isolated_from_tenant_permissions() -> None:
    assert has_permission(Role.SUPER_ADMIN, Permission.PLATFORM_ORGS_MANAGE)
    assert has_permission(Role.SUPER_ADMIN, Permission.PLATFORM_KILL_SWITCH)
    assert has_permission(Role.SUPER_ADMIN, Permission.PLATFORM_AUDIT_READ)

    for forbidden in (
        Permission.ORG_READ,
        Permission.ASSETS_READ,
        Permission.FINDINGS_READ,
        Permission.SCANS_RAW_READ,
        Permission.AUDIT_LOGS_READ,
    ):
        assert not has_permission(Role.SUPER_ADMIN, forbidden)


def test_role_hierarchy_and_separation_of_duties() -> None:
    # Viewer is strictly read-only
    assert has_permission(Role.VIEWER, Permission.FINDINGS_READ)
    assert not has_permission(Role.VIEWER, Permission.FINDINGS_REMEDIATE)
    assert not has_permission(Role.VIEWER, Permission.SCANS_RUN_STANDARD)

    # Developer can remediate & comment, cannot triage accepted_risk/false_positive or launch scans
    assert has_permission(Role.DEVELOPER, Permission.FINDINGS_REMEDIATE)
    assert has_permission(Role.DEVELOPER, Permission.FINDINGS_COMMENT)
    assert not has_permission(Role.DEVELOPER, Permission.FINDINGS_TRIAGE)
    assert not has_permission(Role.DEVELOPER, Permission.SCANS_RUN_STANDARD)

    # Security Analyst can triage & run standard scans, cannot run intrusive or assign roles
    assert has_permission(Role.SECURITY_ANALYST, Permission.SCANS_RUN_STANDARD)
    assert has_permission(Role.SECURITY_ANALYST, Permission.FINDINGS_TRIAGE)
    assert not has_permission(Role.SECURITY_ANALYST, Permission.SCANS_RUN_INTRUSIVE)
    assert not has_permission(Role.SECURITY_ANALYST, Permission.MEMBERS_ASSIGN_ROLE)

    # Security Admin can run intrusive scans & manage API keys, cannot delete org
    assert has_permission(Role.SECURITY_ADMIN, Permission.SCANS_RUN_INTRUSIVE)
    assert has_permission(Role.SECURITY_ADMIN, Permission.API_KEYS_MANAGE)
    assert not has_permission(Role.SECURITY_ADMIN, Permission.ORG_DELETE)

    # Org Owner holds full org permissions including delete and export
    assert has_permission(Role.ORG_OWNER, Permission.ORG_DELETE)
    assert has_permission(Role.ORG_OWNER, Permission.ORG_DATA_EXPORT)


def test_api_key_scope_intersection_blocks_privilege_escalation() -> None:
    # Key created by org_owner cannot exceed scopes or use interactive-only perms
    scopes = frozenset(
        {
            Permission.SCANS_RUN_STANDARD.value,
            Permission.ORG_DELETE.value,
            Permission.MEMBERS_ASSIGN_ROLE.value,
        }
    )
    eff = effective_permissions(Role.ORG_OWNER, api_key_scopes=scopes)
    assert Permission.SCANS_RUN_STANDARD in eff
    assert Permission.FINDINGS_READ not in eff
    for interactive_only in API_KEY_DISALLOWED_PERMISSIONS:
        assert interactive_only not in eff


def test_role_assignment_boundaries() -> None:
    assert can_manage_target_role(Role.ORG_OWNER, Role.ORG_OWNER)
    assert can_manage_target_role(Role.ORG_OWNER, Role.SECURITY_ADMIN)
    assert not can_manage_target_role(Role.ORG_OWNER, Role.SUPER_ADMIN)

    assert can_manage_target_role(Role.SECURITY_ADMIN, Role.SECURITY_ANALYST)
    assert not can_manage_target_role(Role.SECURITY_ADMIN, Role.ORG_OWNER)
    assert not can_manage_target_role(Role.SECURITY_ANALYST, Role.DEVELOPER)
