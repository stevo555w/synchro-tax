"""Worker ARQ: Supabase -> ClamAV -> callback NestJS signé."""

import hashlib
import json
import logging
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any, ClassVar

import httpx
from arq import Retry
from arq.connections import RedisSettings

from app.core.config import settings
from app.core.security import create_signature
from app.schemas.models import ScanDocumentIn
from app.services.antivirus import scan_bytes
from app.services.supabase_storage import download_document

logger = logging.getLogger(__name__)


def _worker_redis_settings() -> RedisSettings:
    """Exige un Redis explicite avant de lancer un worker."""
    if not settings.redis_url:
        raise RuntimeError("REDIS_URL doit être configuré pour le worker ARQ.")
    return RedisSettings.from_dsn(settings.redis_url)


async def _notify_api(
    payload: ScanDocumentIn,
    correlation_id: str,
    scan_status: str,
) -> None:
    """Envoie le résultat au callback NestJS, signé sur les octets transmis."""
    if not settings.api_callback_url:
        raise RuntimeError("API_CALLBACK_URL n'est pas configuré.")
    pathname = f"/v1/documents/{payload.document_id}/scan-result"
    body = json.dumps(
        {
            "organizationId": payload.organization_id,
            "documentId": payload.document_id,
            "status": scan_status,
            "scannedAt": datetime.now(UTC)
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z"),
        },
        separators=(",", ":"),
    ).encode("utf-8")
    timestamp = str(int(datetime.now(UTC).timestamp()))
    signature = create_signature(
        settings.service_hmac_secret,
        timestamp,
        pathname,
        body,
    )
    url = f"{settings.api_callback_url.rstrip('/')}{pathname}"
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post(
            url,
            content=body,
            headers={
                "Content-Type": "application/json",
                "X-Service-Timestamp": timestamp,
                "X-Signature": signature,
                "X-Correlation-Id": correlation_id,
            },
        )
        response.raise_for_status()


async def scan_document_job(ctx: dict[str, Any], job: dict[str, str]) -> dict[str, str]:
    """Télécharge puis analyse un document et notifie NestJS de l'état terminal."""
    payload = ScanDocumentIn.model_validate(job["document"])
    correlation_id = job["correlationId"]
    attempt = int(ctx.get("job_try", 1))
    max_tries = int(ctx.get("max_tries", 3))
    try:
        content = await download_document(
            payload.organization_id,
            payload.storage_key,
        )
        if hashlib.sha256(content).hexdigest() != payload.sha256:
            raise ValueError("L'empreinte Storage ne correspond pas au document.")
        scan_status = await scan_bytes(content)
    except (
        httpx.HTTPError,
        OSError,
        TimeoutError,
        RuntimeError,
        ValueError,
    ) as error:
        if attempt < max_tries:
            logger.warning(
                "Le scan documentaire sera réessayé (document=%s, tentative=%s).",
                payload.document_id,
                attempt,
            )
            raise Retry(defer=min(2**attempt, 30)) from error
        logger.error(
            "Le scan documentaire a échoué après les reprises (document=%s, cause=%s).",
            payload.document_id,
            type(error).__name__,
        )
        scan_status = "failed"

    try:
        await _notify_api(payload, correlation_id, scan_status)
    except (httpx.HTTPError, OSError, TimeoutError) as error:
        if attempt < max_tries:
            raise Retry(defer=min(2**attempt, 30)) from error
        logger.error(
            "Le callback NestJS a échoué après les reprises (document=%s, cause=%s).",
            payload.document_id,
            type(error).__name__,
        )
        raise
    return {"documentId": payload.document_id, "status": scan_status}


class WorkerSettings:
    """Configuration du worker ARQ, exécuté séparément du serveur HTTP."""

    functions: ClassVar[list[Callable[..., Any]]] = [scan_document_job]
    max_tries: ClassVar[int] = 3
    redis_settings: ClassVar[RedisSettings] = _worker_redis_settings()
