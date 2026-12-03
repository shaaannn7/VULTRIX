"""Tenant-isolated S3/MinIO object storage client."""

from __future__ import annotations

import asyncio
from pathlib import PurePosixPath
from typing import TYPE_CHECKING, Protocol

import boto3
from botocore.exceptions import ClientError

if TYPE_CHECKING:
    from uuid import UUID


def org_artifact_key(org_id: UUID, *segments: str) -> str:
    """Build a strictly org-prefixed S3 key (`orgs/{org_id}/...`) rejecting traversal."""
    cleaned: list[str] = []
    for seg in segments:
        part = seg.strip("/")
        if not part or part in {".", ".."} or ".." in PurePosixPath(part).parts:
            raise ValueError(f"Unsafe object storage path segment: {seg!r}")
        cleaned.append(part)
    if not cleaned:
        raise ValueError("At least one object key segment is required")
    return f"orgs/{org_id}/" + "/".join(cleaned)


class ObjectStorage(Protocol):
    """Protocol for tenant-scoped artifact storage."""

    async def health_check(self) -> bool: ...

    async def put_bytes(self, key: str, data: bytes, *, content_type: str) -> None: ...

    async def get_bytes(self, key: str) -> bytes: ...

    async def delete_prefix(self, prefix: str) -> int: ...


class S3ObjectStorage:
    """Boto3-backed S3/MinIO storage wrapper."""

    def __init__(
        self,
        *,
        endpoint_url: str,
        access_key: str,
        secret_key: str,
        bucket: str,
        region: str = "us-east-1",
        use_ssl: bool = False,
    ) -> None:
        self._bucket = bucket
        self._client = boto3.client(
            "s3",
            endpoint_url=endpoint_url,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name=region,
            use_ssl=use_ssl,
        )

    async def health_check(self) -> bool:
        def _head() -> bool:
            try:
                self._client.head_bucket(Bucket=self._bucket)
                return True
            except ClientError:
                return False

        return await asyncio.to_thread(_head)

    async def put_bytes(
        self, key: str, data: bytes, *, content_type: str = "application/octet-stream"
    ) -> None:
        await asyncio.to_thread(
            self._client.put_object,
            Bucket=self._bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
        )

    async def get_bytes(self, key: str) -> bytes:
        def _get() -> bytes:
            resp = self._client.get_object(Bucket=self._bucket, Key=key)
            return bytes(resp["Body"].read())

        return await asyncio.to_thread(_get)

    async def delete_prefix(self, prefix: str) -> int:
        def _delete() -> int:
            deleted = 0
            paginator = self._client.get_paginator("list_objects_v2")
            for page in paginator.paginate(Bucket=self._bucket, Prefix=prefix):
                objects = [{"Key": obj["Key"]} for obj in page.get("Contents", [])]
                if objects:
                    self._client.delete_objects(Bucket=self._bucket, Delete={"Objects": objects})
                    deleted += len(objects)
            return deleted

        return await asyncio.to_thread(_delete)
