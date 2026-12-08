"""Product image storage in MinIO (S3 API). boto3 is blocking, so calls run in a thread."""

import json
import logging
import uuid

import boto3
from botocore.client import Config as BotoConfig
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException, UploadFile, status
from starlette.concurrency import run_in_threadpool

from .config import settings

logger = logging.getLogger(__name__)

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
}

_client = boto3.client(
    "s3",
    endpoint_url=f"{'https' if settings.MINIO_SECURE else 'http'}://{settings.MINIO_ENDPOINT}",
    aws_access_key_id=settings.MINIO_ACCESS_KEY,
    aws_secret_access_key=settings.MINIO_SECRET_KEY,
    config=BotoConfig(signature_version="s3v4", connect_timeout=5, read_timeout=30),
    region_name="us-east-1",
)

_public_prefix = f"{settings.MINIO_PUBLIC_URL.rstrip('/')}/{settings.MINIO_BUCKET}/"


def _ensure_bucket() -> None:
    bucket = settings.MINIO_BUCKET
    existing = {b["Name"] for b in _client.list_buckets().get("Buckets", [])}
    if bucket not in existing:
        _client.create_bucket(Bucket=bucket)
    public_read = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": "*",
                "Action": "s3:GetObject",
                "Resource": f"arn:aws:s3:::{bucket}/*",
            }
        ],
    }
    _client.put_bucket_policy(Bucket=bucket, Policy=json.dumps(public_read))


async def ensure_bucket() -> None:
    try:
        await run_in_threadpool(_ensure_bucket)
    except (BotoCoreError, ClientError):
        # Not fatal at startup: uploads will report a clear error until storage is reachable.
        logger.exception("Could not prepare image bucket %s", settings.MINIO_BUCKET)


async def upload_image(image: UploadFile) -> str:
    extension = ALLOWED_IMAGE_TYPES.get(image.content_type or "")
    if extension is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Image must be JPEG, PNG, WebP or GIF",
        )
    data = await image.read(settings.MAX_IMAGE_BYTES + 1)
    if len(data) > settings.MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=f"Image must be at most {settings.MAX_IMAGE_BYTES // (1024 * 1024)} MB",
        )
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Image file is empty")

    key = f"{uuid.uuid4()}.{extension}"
    try:
        await run_in_threadpool(
            _client.put_object,
            Bucket=settings.MINIO_BUCKET,
            Key=key,
            Body=data,
            ContentType=image.content_type,
        )
    except (BotoCoreError, ClientError):
        logger.exception("Image upload failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Image storage is unavailable",
        )
    return _public_prefix + key


async def delete_image(image_url: str | None) -> None:
    """Best effort: a leftover file is harmless, a failed request is not."""
    if not image_url or not image_url.startswith(_public_prefix):
        return
    key = image_url[len(_public_prefix):]
    try:
        await run_in_threadpool(_client.delete_object, Bucket=settings.MINIO_BUCKET, Key=key)
    except (BotoCoreError, ClientError):
        logger.warning("Could not delete image %s", key, exc_info=True)
