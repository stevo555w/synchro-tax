"""Routes interservices de scan, OCR et horodatage RFC 3161."""

import logging
from datetime import UTC, datetime

import httpx
from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, HTTPException, Request, status
from redis.exceptions import RedisError

from app.core.config import settings
from app.core.security import verify_signature
from app.schemas.models import (
    ExtractReceiptIn,
    ExtractReceiptOut,
    ParseStatementIn,
    ParseStatementOut,
    RequestTimestampIn,
    ScanDocumentIn,
    ScanDocumentOut,
    TimestampOut,
    VerifyTimestampIn,
    VerifyTimestampOut,
)
from app.services.core_service import extract_receipt
from app.services.idempotency import execute_idempotently
from app.services.rfc3161_tsa import request_timestamp, verify_timestamp
from app.services.statement_parser import parse_statement

logger = logging.getLogger(__name__)
router = APIRouter()


@router.post(
    "/v1/documents/scan",
    response_model=ScanDocumentOut,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(verify_signature)],
)
async def v1_scan_document(
    payload: ScanDocumentIn, request: Request
) -> ScanDocumentOut:
    """Enfile le scan antivirus dans Redis/ARQ, avec un identifiant déterministe."""
    expected_prefix = f"orgs/{payload.organization_id}/docs/"
    if not payload.storage_key.startswith(
        expected_prefix
    ) or ".." in payload.storage_key.split("/"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="La clé Storage ne correspond pas à l'organisation du document.",
        )
    if not all(
        (
            settings.supabase_url,
            settings.supabase_service_role_key,
            settings.clamav_host,
            settings.api_callback_url,
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le pipeline de scan Supabase/ClamAV/callback n'est pas entièrement configuré.",
        )
    pool: ArqRedis | None = getattr(request.app.state, "arq_pool", None)
    if pool is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La file de scan documentaire n'est pas disponible.",
        )

    job_id = f"document-scan:{payload.document_id}"
    correlation_id = request.headers.get("x-correlation-id", "")
    try:
        await pool.enqueue_job(
            "scan_document_job",
            {
                "document": payload.model_dump(by_alias=True),
                "correlationId": correlation_id,
            },
            _job_id=job_id,
        )
    except (RedisError, OSError, TimeoutError) as error:
        logger.error(
            "Impossible de mettre le scan en file (document=%s, cause=%s).",
            payload.document_id,
            type(error).__name__,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="La file de scan documentaire est temporairement indisponible.",
        ) from error
    return ScanDocumentOut(accepted=True, jobId=job_id)


@router.post(
    "/v1/extract-receipt",
    response_model=ExtractReceiptOut,
    dependencies=[Depends(verify_signature)],
)
async def v1_extract_receipt(payload: ExtractReceiptIn) -> ExtractReceiptOut:
    """Retourne des propositions OCR; aucune valeur n'est persistée."""
    if payload.kind not in {"receipt", "invoice_pdf", "payment_receipt"}:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="L'extraction OCR est réservée aux reçus et factures.",
        )
    return await extract_receipt(payload)


@router.post(
    "/v1/parse-statement",
    response_model=ParseStatementOut,
    dependencies=[Depends(verify_signature)],
)
def v1_parse_statement(payload: ParseStatementIn) -> ParseStatementOut:
    """Analyse un relevé et retourne uniquement des propositions à confirmer."""
    return parse_statement(payload)


@router.post(
    "/v1/documents/timestamp",
    response_model=TimestampOut,
    dependencies=[Depends(verify_signature)],
)
async def v1_request_timestamp(
    payload: RequestTimestampIn,
    request: Request,
) -> TimestampOut:
    """Demande au fournisseur configuré un jeton RFC 3161 vérifié."""

    async def create_token() -> TimestampOut:
        try:
            authority, token_base64, stamped_at = await request_timestamp(
                payload.sha256
            )
        except (RuntimeError, OSError, httpx.HTTPError, TimeoutError) as error:
            logger.error(
                "Demande TSA indisponible (document=%s, cause=%s).",
                payload.document_id,
                type(error).__name__,
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Le fournisseur d'horodatage RFC 3161 est indisponible.",
            ) from error
        return TimestampOut(
            authority=authority,
            hashAlgorithm="sha256",
            tokenBase64=token_base64,
            stampedAt=stamped_at,
        )

    return await execute_idempotently(
        request,
        "timestamp-create",
        TimestampOut,
        create_token,
    )


@router.post(
    "/v1/documents/timestamp/verify",
    response_model=VerifyTimestampOut,
    dependencies=[Depends(verify_signature)],
)
async def v1_verify_timestamp(
    payload: VerifyTimestampIn,
    request: Request,
) -> VerifyTimestampOut:
    """Vérifie la preuve RFC 3161 sans modifier ni enregistrer de données."""

    async def check_token() -> VerifyTimestampOut:
        try:
            valid = await verify_timestamp(
                payload.sha256,
                payload.authority,
                payload.token_base64,
            )
        except (RuntimeError, OSError, TimeoutError) as error:
            logger.error(
                "Vérification TSA indisponible (document=%s, cause=%s).",
                payload.document_id,
                type(error).__name__,
            )
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="La vérification RFC 3161 est temporairement indisponible.",
            ) from error
        verified_at = datetime.now(UTC) if valid else None
        return VerifyTimestampOut(valid=valid, verifiedAt=verified_at)

    return await execute_idempotently(
        request,
        "timestamp-verify",
        VerifyTimestampOut,
        check_token,
    )
