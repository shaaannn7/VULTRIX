"""Pydantic v2 DTOs for the identity directory module (login system removed)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


@dataclass(frozen=True, slots=True)
class WorkspacePrincipal:
    """Active workspace operator identity (no login required)."""

    user_id: UUID
    email: str
    is_super_admin: bool


class UserCreateRequest(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=1, max_length=200)


class UserProfileResponse(BaseModel):
    id: UUID
    email: str
    full_name: str
    is_super_admin: bool
    status: str
    created_at: datetime


class UserUpdateRequest(BaseModel):
    full_name: str = Field(min_length=1, max_length=200)


@dataclass(frozen=True, slots=True)
class UserSummary:
    id: UUID
    email: str
    full_name: str
