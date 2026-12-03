-- Idempotent role setup for PostgreSQL dual-role tenant isolation (ADR-0002).
-- vultrix_migrator: owns schema & runs Alembic migrations.
-- vultrix_app: runtime API/worker role with NOBYPASSRLS (cannot bypass FORCE ROW LEVEL SECURITY).

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vultrix_migrator') THEN
        CREATE ROLE vultrix_migrator WITH LOGIN PASSWORD 'change_me_migrator_dev_only' NOSUPERUSER NOCREATEDB NOCREATEROLE;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'vultrix_app') THEN
        CREATE ROLE vultrix_app WITH LOGIN PASSWORD 'change_me_app_dev_only' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
    END IF;
END
$$;

GRANT CREATE, USAGE ON SCHEMA public TO vultrix_migrator;
GRANT USAGE ON SCHEMA public TO vultrix_app;

-- Ensure future tables/sequences created by vultrix_migrator grant least-privilege access to vultrix_app.
ALTER DEFAULT PRIVILEGES FOR ROLE vultrix_migrator IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO vultrix_app;
ALTER DEFAULT PRIVILEGES FOR ROLE vultrix_migrator IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO vultrix_app;
