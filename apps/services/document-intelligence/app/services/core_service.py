"""Extraction OCR sans persistance; les valeurs retournées restent des suggestions."""

import asyncio
import base64
import binascii
import io
import re
import time
from datetime import date
from decimal import Decimal, InvalidOperation

import pytesseract  # type: ignore[import-untyped]
from fastapi import HTTPException, status
from pdf2image.exceptions import (
    PDFInfoNotInstalledError,
    PDFPageCountError,
    PDFPopplerTimeoutError,
    PDFSyntaxError,
    PopplerNotInstalledError,
)
from PIL import Image, ImageOps, UnidentifiedImageError
from pypdf import PdfReader
from pypdf.errors import PdfReadError

from app.core.config import settings
from app.schemas.models import ExtractReceiptIn, ExtractReceiptOut

_SUPPORTED_MIME_TYPES = {
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp",
}
_TOTAL_PATTERN = re.compile(
    r"(?im)(?:total(?:\s+(?:ttc|a payer|à payer))?|montant\s+total|"
    r"net\s+a\s+payer|net\s+à\s+payer|amount\s+due|grand\s+total)"
    r"\s*[:\-]?\s*([0-9][0-9 .\u00a0]*(?:[,.][0-9]{1,2})?)"
)
_DATE_PATTERN = re.compile(
    r"\b(?:"
    r"(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])"
    r"|"
    r"(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20\d{2})"
    r")\b"
)
_NIU_PATTERN = re.compile(r"(?i)\b(?:NIU|NUI|TIN)\s*[:#-]?\s*([A-Z0-9-]{4,40})")
_CURRENCY_PATTERN = re.compile(r"(?i)\b(XAF|XOF|XCD|EUR|USD|GBP|CAD|FCFA|CFA)\b")


def decode_document(content_base64: str) -> bytes:
    """Décode strictement un contenu base64 et applique la limite de taille."""
    try:
        content = base64.b64decode(content_base64, validate=True)
    except (binascii.Error, ValueError) as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Le contenu du document n'est pas du base64 valide.",
        ) from error
    if not content or len(content) > settings.max_document_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Le document est vide ou dépasse la taille maximale autorisée.",
        )
    return content


def _validate_file_signature(mime_type: str, content: bytes) -> None:
    """Vérifie que la signature binaire correspond au MIME déclaré."""
    signatures = {
        "application/pdf": content.startswith(b"%PDF-"),
        "image/jpeg": content.startswith(b"\xff\xd8\xff"),
        "image/png": content.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/webp": (
            len(content) >= 12 and content[:4] == b"RIFF" and content[8:12] == b"WEBP"
        ),
    }
    if mime_type not in _SUPPORTED_MIME_TYPES or not signatures[mime_type]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Le format ou la signature binaire du document est invalide.",
        )


def _extract_text(content: bytes, mime_type: str, deadline: float) -> str:
    """Extrait du texte PDF natif ou exécute Tesseract sur les pages/images."""
    try:
        if mime_type == "application/pdf":
            reader = PdfReader(io.BytesIO(content), strict=False)
            if len(reader.pages) > settings.ocr_max_pdf_pages:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Le PDF contient trop de pages pour une extraction interactive.",
                )
            text = "\n".join(page.extract_text() or "" for page in reader.pages)
            if text.strip():
                return text

            from pdf2image import convert_from_bytes

            images = convert_from_bytes(
                content,
                first_page=1,
                last_page=settings.ocr_max_pdf_pages,
                timeout=max(
                    1,
                    int(
                        min(
                            settings.ocr_timeout_seconds,
                            _remaining_seconds(deadline),
                        )
                    ),
                ),
            )
            return "\n".join(
                pytesseract.image_to_string(
                    image,
                    lang=settings.ocr_language,
                    timeout=min(
                        settings.ocr_timeout_seconds,
                        _remaining_seconds(deadline),
                    ),
                )
                for image in images
            )

        with Image.open(io.BytesIO(content)) as image:
            if image.width * image.height > 40_000_000:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="La résolution de l'image dépasse la limite autorisée.",
                )
            normalized = ImageOps.exif_transpose(image).convert("RGB")
            return pytesseract.image_to_string(
                normalized,
                lang=settings.ocr_language,
                timeout=min(
                    settings.ocr_timeout_seconds,
                    _remaining_seconds(deadline),
                ),
            )
    except HTTPException:
        raise
    except (
        UnidentifiedImageError,
        Image.DecompressionBombError,
        OSError,
        ValueError,
        PdfReadError,
        PDFSyntaxError,
    ) as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Le document n'a pas pu être décodé.",
        ) from error
    except (
        PDFInfoNotInstalledError,
        PDFPageCountError,
        PDFPopplerTimeoutError,
        PopplerNotInstalledError,
        pytesseract.TesseractError,
        pytesseract.TesseractNotFoundError,
        TimeoutError,
    ) as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le moteur OCR est indisponible ou a dépassé son délai.",
        ) from error


def _remaining_seconds(deadline: float) -> float:
    """Retourne le budget restant ou interrompt une extraction expirée."""
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise TimeoutError("Le budget total d'extraction OCR est épuisé.")
    return remaining


def _normalize_amount(raw: str) -> str | None:
    """Normalise un montant reconnu en chaîne décimale sans perte de précision."""
    normalized = raw.replace("\u00a0", "").replace(" ", "")
    if len(normalized) > 80:
        return None
    if "," in normalized and "." in normalized:
        decimal_separator = (
            "," if normalized.rfind(",") > normalized.rfind(".") else "."
        )
        thousands_separator = "." if decimal_separator == "," else ","
        normalized = normalized.replace(thousands_separator, "")
        normalized = normalized.replace(decimal_separator, ".")
    elif "," in normalized:
        normalized = normalized.replace(".", "").replace(",", ".")
    try:
        amount = Decimal(normalized)
    except InvalidOperation:
        return None
    if not amount.is_finite() or amount < 0:
        return None
    return format(amount, "f")


def _extract_date(text: str) -> date | None:
    """Reconnaît les dates ISO et les formats courants francophones."""
    match = _DATE_PATTERN.search(text)
    if not match:
        return None
    try:
        if match.group(1):
            year, month, day = (
                int(match.group(1)),
                int(match.group(2)),
                int(match.group(3)),
            )
        else:
            day, month, year = (
                int(match.group(4)),
                int(match.group(5)),
                int(match.group(6)),
            )
        return date(year, month, day)
    except ValueError:
        return None


async def extract_receipt(payload: ExtractReceiptIn) -> ExtractReceiptOut:
    """Extrait des propositions sans écrire en base ni valider une transaction."""
    content = decode_document(payload.content_base64)
    _validate_file_signature(payload.mime_type, content)
    deadline = time.monotonic() + settings.ocr_total_timeout_seconds
    text = await asyncio.to_thread(
        _extract_text,
        content,
        payload.mime_type,
        deadline,
    )
    normalized_text = text.replace("\x00", " ").strip()
    if not normalized_text:
        return ExtractReceiptOut(
            documentId=payload.document_id,
            lines=[],
            confidence=None,
            warnings=[
                "Aucun texte exploitable n'a été détecté; saisie manuelle requise."
            ],
        )

    amount_match = _TOTAL_PATTERN.search(normalized_text)
    amount = _normalize_amount(amount_match.group(1)) if amount_match else None
    currency_match = _CURRENCY_PATTERN.search(normalized_text)
    currency = currency_match.group(1).upper() if currency_match else None
    if currency in {"CFA", "FCFA"}:
        currency = "XAF"

    date_value = _extract_date(normalized_text)
    niu_match = _NIU_PATTERN.search(normalized_text)
    candidate_name = next(
        (
            line.strip()[:255]
            for line in normalized_text.splitlines()
            if len(line.strip()) >= 3 and re.search(r"[A-Za-zÀ-ÿ]", line)
        ),
        None,
    )
    warnings = [
        "Les champs extraits sont des propositions et doivent être vérifiés.",
        "Les lignes détaillées ne sont pas inférées automatiquement.",
        "Aucun score de confiance calibré n'est fourni par l'extracteur local.",
    ]

    return ExtractReceiptOut(
        documentId=payload.document_id,
        amount=amount,
        currency=currency,
        date=date_value,
        supplierName=candidate_name,
        supplierNiu=niu_match.group(1) if niu_match else None,
        lines=[],
        confidence=None,
        warnings=warnings,
    )
