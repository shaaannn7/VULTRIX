"""Application settings loaded from environment variables."""

from __future__ import annotations

import base64
from enum import StrEnum
from functools import lru_cache

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class DeploymentMode(StrEnum):
    """Supported deployment modes from a single codebase."""

    SAAS = "saas"
    SELF_HOSTED = "self_hosted"


class Settings(BaseSettings):
    """Typed platform configuration with secure defaults."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    deployment_mode: DeploymentMode = DeploymentMode.SELF_HOSTED
    environment: str = "development"
    log_level: str = "INFO"
    log_format: str = "json"

    api_host: str = "0.0.0.0"  # noqa: S104
    api_port: int = 8000
    api_cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:5173", "http://localhost:3000"]
    )
    app_base_url: str = "http://localhost:5173"

    database_url: str = (
        "postgresql+asyncpg://vultrix_app:change_me_app_dev_only@127.0.0.1:5432/vultrix"
    )
    database_migrator_url: str = (
        "postgresql+psycopg://vultrix_migrator:change_me_migrator_dev_only@127.0.0.1:5432/vultrix"
    )
    db_pool_size: int = 10
    db_max_overflow: int = 20

    redis_url: str = "redis://127.0.0.1:6379/0"

    s3_endpoint_url: str = "http://127.0.0.1:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: SecretStr = SecretStr("change_me_minio_dev_only")
    s3_bucket: str = "vultrix-artifacts"
    s3_region: str = "us-east-1"
    s3_use_ssl: bool = False

    kms_backend: str = "env"
    kms_master_key_b64: SecretStr = SecretStr("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
    kms_key_version: str = "v1"

    allow_internal_scanning: bool = False
    global_kill_switch: bool = False
    ai_enabled_global: bool = False

    @field_validator("kms_master_key_b64")
    @classmethod
    def _validate_kms_master_key(cls, value: SecretStr) -> SecretStr:
        raw = base64.b64decode(value.get_secret_value().encode("ascii"), validate=True)
        if len(raw) != 32:
            raise ValueError("KMS_MASTER_KEY_B64 must decode to exactly 32 bytes")
        return value


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
