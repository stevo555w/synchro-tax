"""Client RFC 3161 basé sur OpenSSL et un fournisseur TSA configurable."""

import asyncio
import base64
import binascii
import re
import tempfile
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from pathlib import Path

import httpx

from app.core.config import settings

_SHA256_PATTERN = re.compile(r"^[0-9a-f]{64}$")
_TIMESTAMP_PATTERN = re.compile(r"(?m)^\s*Time stamp:\s*(.+?)\s*$")


def _require_tsa_settings() -> tuple[str, str, str]:
    """Valide la configuration TSA sans journaliser les paramètres sensibles."""
    if not settings.tsa_url or not settings.tsa_ca_file or not settings.tsa_authority:
        raise RuntimeError("Le fournisseur TSA RFC 3161 n'est pas configuré.")
    if not settings.tsa_url.startswith(("https://", "http://")):
        raise RuntimeError("TSA_URL doit utiliser HTTP ou HTTPS.")
    if not Path(settings.tsa_ca_file).is_file():
        raise RuntimeError("Le fichier de confiance TSA est absent.")
    return settings.tsa_url, settings.tsa_ca_file, settings.tsa_authority


async def _openssl(*arguments: str) -> bytes:
    """Exécute OpenSSL avec délai borné et sans shell."""
    process = await asyncio.create_subprocess_exec(
        "openssl",
        "ts",
        *arguments,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, _stderr = await asyncio.wait_for(
            process.communicate(),
            timeout=settings.tsa_timeout_seconds,
        )
    except TimeoutError:
        process.kill()
        await process.wait()
        raise RuntimeError("OpenSSL TSA a dépassé son délai.") from None
    if process.returncode != 0:
        raise RuntimeError("OpenSSL n'a pas validé la réponse TSA.")
    return stdout


def _parse_timestamp(output: bytes) -> datetime:
    """Extrait la date d'émission textuelle exposée par OpenSSL."""
    match = _TIMESTAMP_PATTERN.search(output.decode("utf-8", errors="replace"))
    if not match:
        raise RuntimeError("La réponse TSA ne contient pas de date d'émission.")
    try:
        value = parsedate_to_datetime(match.group(1))
    except (TypeError, ValueError) as error:
        raise RuntimeError("La date de réponse TSA est invalide.") from error
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


async def request_timestamp(sha256: str) -> tuple[str, str, datetime]:
    """Demande et valide un jeton TSA signé pour l'empreinte fournie."""
    if not _SHA256_PATTERN.fullmatch(sha256):
        raise ValueError("L'empreinte SHA-256 est invalide.")
    tsa_url, ca_file, authority = _require_tsa_settings()

    with tempfile.TemporaryDirectory(prefix="guc-tsa-") as directory:
        query_path = Path(directory) / "request.tsq"
        response_path = Path(directory) / "response.tsr"
        token_path = Path(directory) / "token.der"
        await _openssl(
            "-query",
            "-digest",
            sha256,
            "-sha256",
            "-cert",
            "-out",
            str(query_path),
        )
        query = query_path.read_bytes()
        async with httpx.AsyncClient(timeout=settings.tsa_timeout_seconds) as client:
            response = await client.post(
                tsa_url,
                content=query,
                headers={
                    "Content-Type": "application/timestamp-query",
                    "Accept": "application/timestamp-reply",
                },
            )
            response.raise_for_status()
            if len(response.content) > 65_536:
                raise RuntimeError("La réponse TSA dépasse la taille maximale.")
            response_path.write_bytes(response.content)
        timestamp_output = await _openssl(
            "-reply",
            "-in",
            str(response_path),
            "-text",
        )
        await _openssl(
            "-verify",
            "-in",
            str(response_path),
            "-digest",
            sha256,
            "-CAfile",
            ca_file,
        )
        await _openssl(
            "-reply",
            "-in",
            str(response_path),
            "-token_out",
            "-out",
            str(token_path),
        )
        stamped_at = _parse_timestamp(timestamp_output)
        return (
            authority,
            base64.b64encode(token_path.read_bytes()).decode("ascii"),
            stamped_at,
        )


async def verify_timestamp(
    sha256: str,
    authority: str,
    token_base64: str,
) -> bool:
    """Vérifie le jeton RFC 3161 contre l'empreinte et la CA configurée."""
    if not _SHA256_PATTERN.fullmatch(sha256):
        raise ValueError("L'empreinte SHA-256 est invalide.")
    _, ca_file, expected_authority = _require_tsa_settings()
    if authority != expected_authority:
        return False
    try:
        token = base64.b64decode(token_base64, validate=True)
    except (binascii.Error, ValueError):
        return False
    if not token or len(token) > 65_536:
        return False

    with tempfile.TemporaryDirectory(prefix="guc-tsa-verify-") as directory:
        token_path = Path(directory) / "token.tsr"
        token_path.write_bytes(token)
        try:
            await _openssl(
                "-verify",
                "-token_in",
                "-in",
                str(token_path),
                "-digest",
                sha256,
                "-CAfile",
                ca_file,
            )
        except RuntimeError:
            return False
    return True
