"""Authentification HMAC des appels NestJS vers les routes internes.

La matière signée est identique au client NestJS :
``<timestamp>.<pathname incluant /v1>.<octets HTTP bruts>``.
"""

import hashlib
import hmac
import re
import time

from fastapi import HTTPException, Request, status

from app.core.config import settings

_SIGNATURE_PATTERN = re.compile(r"^sha256=[0-9a-f]{64}$")
MAX_CLOCK_SKEW_SECONDS = 300


def create_signature(
    secret: str,
    timestamp: str,
    pathname: str,
    raw_body: bytes,
) -> str:
    """Crée la signature hexadécimale compatible avec le client NestJS."""
    message = b".".join((timestamp.encode("ascii"), pathname.encode("utf-8"), raw_body))
    digest = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def reject_replay(timestamp: str, now: int | None = None) -> None:
    """Rejette les horodatages absents, invalides, expirés ou dans le futur."""
    if not re.fullmatch(r"\d{10}", timestamp):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Signature de service invalide ou expirée.",
        )
    timestamp_seconds = int(timestamp)
    current_time = int(time.time()) if now is None else now
    if abs(current_time - timestamp_seconds) > MAX_CLOCK_SKEW_SECONDS:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Signature de service invalide ou expirée.",
        )


async def verify_signature(request: Request) -> None:
    """Vérifie HMAC, fenêtre anti-rejeu et clé d'idempotence de la requête."""
    secret = settings.service_hmac_secret
    timestamp = request.headers.get("x-service-timestamp", "")
    signature = request.headers.get("x-signature", "")
    idempotency_key = request.headers.get("idempotency-key", "")

    if len(secret) < 32 or not _SIGNATURE_PATTERN.fullmatch(signature):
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
    expected = create_signature(secret, timestamp, request.url.path, raw_body)
    if not hmac.compare_digest(expected, signature):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Signature de service invalide ou expirée.",
        )
