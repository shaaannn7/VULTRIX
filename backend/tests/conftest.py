"""Session-wide PostgreSQL 18 + Redis + Alembic + FastAPI test fixtures."""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from httpx import ASGITransport, AsyncClient

from vultrix.core.config import DeploymentMode, Settings
from vultrix.main import create_app

if TYPE_CHECKING:
    from collections.abc import AsyncIterator, Iterator

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
INIT_ROLES_SQL = REPO_ROOT / "infra" / "docker" / "postgres" / "init-roles.sql"


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


@dataclass
class RecordingSink:
    """In-memory capture for org invitation tokens."""

    invitation_tokens: dict[str, str] = field(default_factory=dict)

    async def send_org_invitation(
        self, *, to_email: str, org_name: str, role: str, token: str
    ) -> None:
        self.invitation_tokens[to_email] = token


def _find_pg_bin(name: str) -> str:
    candidates = [
        f"/usr/lib/postgresql/18/bin/{name}",
        f"/usr/lib/postgresql/17/bin/{name}",
        f"/usr/lib/postgresql/16/bin/{name}",
        shutil.which(name) or "",
    ]
    for path in candidates:
        if path and Path(path).exists():
            return path
    raise RuntimeError(f"PostgreSQL binary not found: {name}")


@pytest.fixture(scope="session")
def pg_cluster() -> Iterator[dict[str, str]]:
    """Provision an ephemeral real PostgreSQL cluster or connect to CI Postgres."""
    env_migrator = os.environ.get("DATABASE_MIGRATOR_URL")
    env_app = os.environ.get("DATABASE_URL")
    if env_migrator and env_app:
        yield {
            "migrator_url": env_migrator,
            "app_url": env_app,
            "app_sync_url": env_app.replace("+asyncpg", "").replace("+psycopg", ""),
            "migrator_sync_url": env_migrator.replace("+psycopg", ""),
            "admin_dsn": env_migrator.replace("+psycopg", ""),
        }
        return

    pg_dir = Path(tempfile.mkdtemp(prefix="vultrix_pg_"))
    port = _free_port()
    initdb = _find_pg_bin("initdb")
    pg_ctl = _find_pg_bin("pg_ctl")

    subprocess.run(
        [initdb, "-D", str(pg_dir), "-A", "trust", "-U", "postgres", "--encoding=UTF8"],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    subprocess.run(
        [
            pg_ctl,
            "-D",
            str(pg_dir),
            "-o",
            f"-p {port} -k {pg_dir} -h 127.0.0.1",
            "-l",
            str(pg_dir / "pg.log"),
            "start",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    admin_dsn = f"postgresql://postgres@127.0.0.1:{port}/postgres"
    db_name = "vultrix_test"
    try:
        with psycopg.connect(admin_dsn, autocommit=True) as conn:
            conn.execute(f"CREATE DATABASE {db_name}")
        test_admin_dsn = f"postgresql://postgres@127.0.0.1:{port}/{db_name}"
        with psycopg.connect(test_admin_dsn, autocommit=True) as conn:
            conn.execute(INIT_ROLES_SQL.read_text(encoding="utf-8"))

        migrator_url = f"postgresql+psycopg://vultrix_migrator:change_me_migrator_dev_only@127.0.0.1:{port}/{db_name}"
        app_url = (
            f"postgresql+asyncpg://vultrix_app:change_me_app_dev_only@127.0.0.1:{port}/{db_name}"
        )
        app_sync_url = f"postgresql://vultrix_app:change_me_app_dev_only@127.0.0.1:{port}/{db_name}"
        migrator_sync_url = (
            f"postgresql://vultrix_migrator:change_me_migrator_dev_only@127.0.0.1:{port}/{db_name}"
        )

        # Verify reversible migrations: upgrade -> downgrade -> upgrade
        cfg = Config(str(BACKEND_DIR / "alembic.ini"))
        cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
        cfg.set_main_option("sqlalchemy.url", migrator_url)
        command.upgrade(cfg, "head")
        command.downgrade(cfg, "base")
        command.upgrade(cfg, "head")

        yield {
            "migrator_url": migrator_url,
            "app_url": app_url,
            "app_sync_url": app_sync_url,
            "migrator_sync_url": migrator_sync_url,
            "admin_dsn": test_admin_dsn,
        }
    finally:
        subprocess.run(
            [pg_ctl, "-D", str(pg_dir), "stop", "-m", "immediate"],
            check=False,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        shutil.rmtree(pg_dir, ignore_errors=True)


@pytest.fixture(scope="session")
def redis_url() -> Iterator[str]:
    """Start an isolated local Redis server for tests (or reuse CI REDIS_URL)."""
    existing = os.environ.get("REDIS_URL")
    if existing and os.environ.get("CI"):
        yield existing
        return

    redis_bin = shutil.which("redis-server")
    if not redis_bin:
        raise RuntimeError("redis-server binary is required for integration tests")

    redis_dir = Path(tempfile.mkdtemp(prefix="vultrix_redis_"))
    port = _free_port()
    proc = subprocess.Popen(
        [redis_bin, "--port", str(port), "--dir", str(redis_dir), "--save", ""],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    url = f"redis://127.0.0.1:{port}/0"
    try:
        for _ in range(30):
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                    break
            except OSError:
                time.sleep(0.05)
        yield url
    finally:
        proc.terminate()
        proc.wait(timeout=5)
        shutil.rmtree(redis_dir, ignore_errors=True)


@pytest.fixture
def make_settings(pg_cluster: dict[str, str], redis_url: str) -> Any:
    def _factory(*, deployment_mode: DeploymentMode = DeploymentMode.SELF_HOSTED) -> Settings:
        return Settings(
            deployment_mode=deployment_mode,
            environment="test",
            log_format="console",
            database_url=pg_cluster["app_url"],
            database_migrator_url=pg_cluster["migrator_url"],
            redis_url=redis_url,
            kms_master_key_b64="AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        )

    return _factory


@pytest.fixture
async def app_ctx(make_settings: Any) -> AsyncIterator[dict[str, Any]]:
    """Yield live FastAPI app + httpx client + invite sink."""
    settings = make_settings(deployment_mode=DeploymentMode.SAAS)
    sink = RecordingSink()
    app = create_app(settings=settings, invitation_sender=sink)
    async with app.router.lifespan_context(app):
        await app.state.redis.client.flushdb()
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://testserver") as client:
            yield {"app": app, "client": client, "sink": sink, "settings": settings}
