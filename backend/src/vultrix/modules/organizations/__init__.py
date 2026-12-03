"""Public facade for the organizations module."""

from vultrix.modules.organizations.admin_router import admin_router
from vultrix.modules.organizations.rbac import Permission, Role, has_permission
from vultrix.modules.organizations.router import router
from vultrix.modules.organizations.schemas import (
    InvitationSender,
    OrgCaller,
    OrgResponse,
    UserDirectoryProtocol,
)
from vultrix.modules.organizations.service import OrganizationService, PlatformAdminService

__all__ = [
    "InvitationSender",
    "OrgCaller",
    "OrgResponse",
    "OrganizationService",
    "Permission",
    "PlatformAdminService",
    "Role",
    "UserDirectoryProtocol",
    "admin_router",
    "has_permission",
    "router",
]
