"""HMAC request authentication compatible with document-intelligence."""

import hashlib
import hmac
import re
import time

from app.core.config import settings
from fastapi import HTTPException, Request, status

SIGNATURE_PATTERN = re.compile(r"^sha256=[0-9a-f]{64}$")
MAX_CLOCK_SKEW_SECONDS = 300


def create_signature(
    secret: str,
    timestamp: str,
    pathname: str,
    raw_body: bytes,
) -> str:
    """Sign ``<timestamp>.<pathname>.<raw body>`` exactly as Nest/document-intelligence."""
    message = b".".join((timestamp.encode("ascii"), pathname.encode("utf-8"), raw_body))
    digest = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def reject_replay(timestamp: str, now: int | None = None) -> None:
    """Reject missing, malformed, expired, or future timestamps."""
    if not re.fullmatch(r"\d{10}", timestamp):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired service signature.",
        )
    current_time = int(time.time()) if now is None else now
    if abs(current_time - int(timestamp)) > MAX_CLOCK_SKEW_SECONDS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired service signature.",
        )


async def verify_signature(request: Request) -> None:
    """Authenticate one request and require its idempotency key."""
    secret = settings.service_hmac_secret
    timestamp = request.headers.get("x-service-timestamp", "")
    signature = request.headers.get("x-signature", "")
    idempotency_key = request.headers.get("idempotency-key", "")
    if len(secret) < 32 or not SIGNATURE_PATTERN.fullmatch(signature):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired service signature.",
        )
    reject_replay(timestamp)
    if not 8 <= len(idempotency_key) <= 120:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Idempotency-Key must contain 8 to 120 characters.",
        )

    raw_body = await request.body()
    expected = create_signature(secret, timestamp, request.url.path, raw_body)
    if not hmac.compare_digest(expected, signature):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired service signature.",
        )
