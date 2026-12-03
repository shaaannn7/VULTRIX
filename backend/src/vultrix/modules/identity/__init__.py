"""Public facade for the identity directory module."""

from vultrix.modules.identity.router import router
from vultrix.modules.identity.schemas import (
    UserProfileResponse,
    UserSummary,
    WorkspacePrincipal,
)
from vultrix.modules.identity.service import DEFAULT_OPERATOR_ID, IdentityService

__all__ = [
    "DEFAULT_OPERATOR_ID",
    "IdentityService",
    "UserProfileResponse",
    "UserSummary",
    "WorkspacePrincipal",
    "router",
]
