"""Phase 1 foundation schema: identity, organizations, RBAC, RLS policies, and audit log.

Revision ID: 0001_phase1_foundation
Revises:
Create Date: 2026-12-02
"""

from __future__ import annotations

from typing import TYPE_CHECKING

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

if TYPE_CHECKING:
    from collections.abc import Sequence

revision: str = "0001_phase1_foundation"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("full_name", sa.String(length=200), nullable=False),
        sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("mfa_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("mfa_totp_secret_enc", sa.LargeBinary(), nullable=True),
        sa.Column("mfa_totp_dek_enc", sa.LargeBinary(), nullable=True),
        sa.Column("mfa_key_version", sa.String(length=32), nullable=True),
        sa.Column("is_super_admin", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("failed_login_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="active"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("email", name="uq_users_email"),
    )
    op.create_index("ix_users_email", "users", ["email"])

    op.create_table(
        "user_sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_family_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("refresh_token_hash", sa.String(length=64), nullable=False),
        sa.Column("mfa_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.Column("user_agent", sa.Text(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("replaced_by_session_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("refresh_token_hash", name="uq_user_sessions_refresh_token_hash"),
    )
    op.create_index("ix_user_sessions_user_id", "user_sessions", ["user_id"])
    op.create_index("ix_user_sessions_token_family_id", "user_sessions", ["token_family_id"])

    op.create_table(
        "email_verification_tokens",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("token_hash", name="uq_email_verification_tokens_token_hash"),
    )
    op.create_index(
        "ix_email_verification_tokens_user_id", "email_verification_tokens", ["user_id"]
    )

    op.create_table(
        "password_reset_tokens",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("token_hash", name="uq_password_reset_tokens_token_hash"),
    )
    op.create_index("ix_password_reset_tokens_user_id", "password_reset_tokens", ["user_id"])

    op.create_table(
        "organizations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="active"),
        sa.Column("retention_days", sa.Integer(), nullable=False, server_default="365"),
        sa.Column("internal_scan_allowed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("ai_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("risk_weights_json", postgresql.JSONB(), nullable=False),
        sa.Column("branding_json", postgresql.JSONB(), nullable=False),
        sa.Column("max_concurrent_scans", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("kill_switch_paused", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("slug", name="uq_organizations_slug"),
    )
    op.create_index("ix_organizations_slug", "organizations", ["slug"])

    op.create_table(
        "organization_memberships",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "org_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="active"),
        sa.Column(
            "invited_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("org_id", "user_id", name="uq_org_memberships_org_user"),
    )
    op.create_index("ix_organization_memberships_org_id", "organization_memberships", ["org_id"])
    op.create_index("ix_organization_memberships_user_id", "organization_memberships", ["user_id"])

    op.create_table(
        "organization_invitations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "org_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "invited_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("token_hash", name="uq_organization_invitations_token_hash"),
    )
    op.create_index("ix_organization_invitations_org_id", "organization_invitations", ["org_id"])

    op.create_table(
        "api_keys",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "org_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("organizations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_by_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("key_prefix", sa.String(length=16), nullable=False),
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column("scopes_json", postgresql.JSONB(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("key_hash", name="uq_api_keys_key_hash"),
    )
    op.create_index("ix_api_keys_org_id", "api_keys", ["org_id"])
    op.create_index("ix_api_keys_key_prefix", "api_keys", ["key_prefix"])

    op.create_table(
        "audit_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("org_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("actor_api_key_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("actor_type", sa.String(length=32), nullable=False),
        sa.Column("action", sa.String(length=128), nullable=False),
        sa.Column("resource_type", sa.String(length=64), nullable=False),
        sa.Column("resource_id", sa.String(length=128), nullable=True),
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.Column("user_agent", sa.Text(), nullable=True),
        sa.Column("outcome", sa.String(length=32), nullable=False),
        sa.Column("details_json", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_audit_logs_org_id_created_at", "audit_logs", ["org_id", "created_at"])
    op.create_index("ix_audit_logs_action", "audit_logs", ["action"])

    # --- Immutable append-only trigger for audit_logs ---
    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
        RETURNS TRIGGER AS $$
        BEGIN
            RAISE EXCEPTION 'audit_logs is append-only; UPDATE and DELETE are forbidden'
                USING ERRCODE = '42501';
        END;
        $$ LANGUAGE plpgsql;

        CREATE TRIGGER trg_audit_logs_immutable
            BEFORE UPDATE OR DELETE ON audit_logs
            FOR EACH STATEMENT
            EXECUTE FUNCTION prevent_audit_log_mutation();
        """
    )

    # --- Row-Level Security (FORCE ROW LEVEL SECURITY) ---
    # 1. organization_memberships (no query back into organizations to avoid RLS recursion)
    op.execute(
        """
        ALTER TABLE organization_memberships ENABLE ROW LEVEL SECURITY;
        ALTER TABLE organization_memberships FORCE ROW LEVEL SECURITY;

        CREATE POLICY memberships_select_policy ON organization_memberships
            FOR SELECT
            USING (
                org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
                OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
            );

        CREATE POLICY memberships_write_policy ON organization_memberships
            FOR ALL
            USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
            WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
        """
    )

    # 2. organizations (tenant isolation + narrow SaaS platform admin registry op)
    op.execute(
        """
        ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
        ALTER TABLE organizations FORCE ROW LEVEL SECURITY;

        CREATE POLICY orgs_select_policy ON organizations
            FOR SELECT
            USING (
                id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
                OR current_setting('app.platform_admin_op', true) = 'true'
                OR EXISTS (
                    SELECT 1 FROM organization_memberships m
                    WHERE m.org_id = organizations.id
                      AND m.user_id = NULLIF(
                          current_setting('app.current_user_id', true), ''
                      )::uuid
                      AND m.status = 'active'
                )
            );

        CREATE POLICY orgs_insert_policy ON organizations
            FOR INSERT
            WITH CHECK (id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

        CREATE POLICY orgs_update_policy ON organizations
            FOR UPDATE
            USING (
                id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
                OR current_setting('app.platform_admin_op', true) = 'true'
            )
            WITH CHECK (
                id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
                OR current_setting('app.platform_admin_op', true) = 'true'
            );

        CREATE POLICY orgs_delete_policy ON organizations
            FOR DELETE
            USING (id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
        """
    )

    # 3. organization_invitations & api_keys: strict org_id isolation
    # Invitations also permit exact 64-hex token_hash match via SET LOCAL app.invite_token_hash
    op.execute(
        """
        ALTER TABLE organization_invitations ENABLE ROW LEVEL SECURITY;
        ALTER TABLE organization_invitations FORCE ROW LEVEL SECURITY;

        CREATE POLICY organization_invitations_select_policy ON organization_invitations
            FOR SELECT
            USING (
                org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
                OR (
                    length(COALESCE(current_setting('app.invite_token_hash', true), '')) = 64
                    AND token_hash = current_setting('app.invite_token_hash', true)
                )
            );

        CREATE POLICY organization_invitations_write_policy ON organization_invitations
            FOR ALL
            USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
            WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);

        ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
        ALTER TABLE api_keys FORCE ROW LEVEL SECURITY;

        CREATE POLICY api_keys_tenant_policy ON api_keys
            FOR ALL
            USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid)
            WITH CHECK (org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid);
        """
    )

    # 4. audit_logs: org-scoped select, platform admin select for org_id IS NULL, append-only
    op.execute(
        """
        ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
        ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

        CREATE POLICY audit_logs_select_policy ON audit_logs
            FOR SELECT
            USING (
                org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
                OR (
                    org_id IS NULL
                    AND current_setting('app.platform_admin_op', true) = 'true'
                )
            );

        CREATE POLICY audit_logs_insert_policy ON audit_logs
            FOR INSERT
            WITH CHECK (
                org_id IS NULL
                OR org_id = NULLIF(current_setting('app.current_org_id', true), '')::uuid
            );
        """
    )

    # --- Explicit role grants if vultrix_app exists ---
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vultrix_app') THEN
                GRANT SELECT, INSERT, UPDATE, DELETE ON
                    users,
                    user_sessions,
                    email_verification_tokens,
                    password_reset_tokens,
                    organizations,
                    organization_memberships,
                    organization_invitations,
                    api_keys
                TO vultrix_app;

                GRANT SELECT, INSERT ON audit_logs TO vultrix_app;
                REVOKE UPDATE, DELETE ON audit_logs FROM vultrix_app;
            END IF;
        END
        $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP POLICY IF EXISTS audit_logs_insert_policy ON audit_logs;")
    op.execute("DROP POLICY IF EXISTS audit_logs_select_policy ON audit_logs;")
    op.execute("DROP POLICY IF EXISTS api_keys_tenant_policy ON api_keys;")
    op.execute(
        "DROP POLICY IF EXISTS organization_invitations_write_policy ON organization_invitations;"
    )
    op.execute(
        "DROP POLICY IF EXISTS organization_invitations_select_policy ON organization_invitations;"
    )
    op.execute("DROP POLICY IF EXISTS orgs_delete_policy ON organizations;")
    op.execute("DROP POLICY IF EXISTS orgs_update_policy ON organizations;")
    op.execute("DROP POLICY IF EXISTS orgs_insert_policy ON organizations;")
    op.execute("DROP POLICY IF EXISTS orgs_select_policy ON organizations;")
    op.execute("DROP POLICY IF EXISTS memberships_write_policy ON organization_memberships;")
    op.execute("DROP POLICY IF EXISTS memberships_select_policy ON organization_memberships;")

    op.execute("DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;")
    op.execute("DROP FUNCTION IF EXISTS prevent_audit_log_mutation();")

    op.drop_index("ix_audit_logs_action", table_name="audit_logs")
    op.drop_index("ix_audit_logs_org_id_created_at", table_name="audit_logs")
    op.drop_table("audit_logs")

    op.drop_index("ix_api_keys_key_prefix", table_name="api_keys")
    op.drop_index("ix_api_keys_org_id", table_name="api_keys")
    op.drop_table("api_keys")

    op.drop_index("ix_organization_invitations_org_id", table_name="organization_invitations")
    op.drop_table("organization_invitations")

    op.drop_index("ix_organization_memberships_user_id", table_name="organization_memberships")
    op.drop_index("ix_organization_memberships_org_id", table_name="organization_memberships")
    op.drop_table("organization_memberships")

    op.drop_index("ix_organizations_slug", table_name="organizations")
    op.drop_table("organizations")

    op.drop_index("ix_password_reset_tokens_user_id", table_name="password_reset_tokens")
    op.drop_table("password_reset_tokens")

    op.drop_index("ix_email_verification_tokens_user_id", table_name="email_verification_tokens")
    op.drop_table("email_verification_tokens")

    op.drop_index("ix_user_sessions_token_family_id", table_name="user_sessions")
    op.drop_index("ix_user_sessions_user_id", table_name="user_sessions")
    op.drop_table("user_sessions")

    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")
