"""HMAC authentication compatible with the NestJS document-intelligence client."""

import hashlib
import hmac
import re
import time

from app.core.config import settings
from fastapi import HTTPException, Request, status

MAX_CLOCK_SKEW_SECONDS = 300
MAX_SIGNED_BODY_BYTES = 512 * 1024
_SIGNATURE_PATTERN = re.compile(r"^sha256=[0-9a-f]{64}$")


def create_signature(
    secret: str, timestamp: str, pathname: str, raw_body: bytes
) -> str:
    """Create the exact signature format used by the inter-service caller."""
    message = b".".join((timestamp.encode("ascii"), pathname.encode("utf-8"), raw_body))
    digest = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def reject_replay(timestamp: str, max_skew: int = MAX_CLOCK_SKEW_SECONDS) -> None:
    """Reject malformed, stale, or future timestamps."""
    if not re.fullmatch(r"\d{10}", timestamp):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Signature de service invalide ou expirée.",
        )
    if abs(int(time.time()) - int(timestamp)) > max_skew:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Signature de service invalide ou expirée.",
        )


async def verify_signature(request: Request) -> None:
    """Verify HMAC, timestamp, request size, and idempotency header."""
    secret = settings.service_hmac_secret
    timestamp = request.headers.get("x-service-timestamp", "")
    signature = request.headers.get("x-signature", "")
    idempotency_key = request.headers.get("idempotency-key", "")
    if len(secret.encode("utf-8")) < 32 or not _SIGNATURE_PATTERN.fullmatch(signature):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Signature de service invalide ou expirée.",
        )
    reject_replay(timestamp)
    if not 8 <= len(idempotency_key) <= 120:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="L'en-tête Idempotency-Key est requis (8 à 120 caractères).",
        )

    raw_body = await request.body()
    if len(raw_body) > MAX_SIGNED_BODY_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Le corps de la requête dépasse la taille autorisée.",
        )
    try:
        expected = create_signature(secret, timestamp, request.url.path, raw_body)
    except (UnicodeEncodeError, ValueError):
        expected = ""
    if not hmac.compare_digest(expected, signature):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Signature de service invalide ou expirée.",
        )
