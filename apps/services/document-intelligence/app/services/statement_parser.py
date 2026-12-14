"""Parsing borné de relevés CSV, XLSX et PDF sans accès ni écriture en base."""

import csv
import hashlib
import io
import itertools
import json
import re
import unicodedata
import zipfile
from collections.abc import Sequence
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import PurePath
from typing import Literal

import pdfplumber
from fastapi import HTTPException, status
from openpyxl import load_workbook
from openpyxl.utils.datetime import from_excel
from openpyxl.utils.exceptions import InvalidFileException
from pdfplumber.utils.exceptions import PdfminerException

from app.core.config import settings
from app.schemas.models import (
    ParseStatementIn,
    ParseStatementOut,
    StatementProposal,
)
from app.services.core_service import decode_document

StatementFormat = Literal["csv", "xlsx", "pdf"]
Direction = Literal["in", "out"]

_CSV_MIMES = {"text/csv", "application/csv", "text/plain"}
_XLSX_MIMES = {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}
_PDF_MIMES = {"application/pdf"}
_CURRENCY_PATTERN = re.compile(r"(?i)\b(XAF|XOF|XCD|EUR|USD|GBP|CAD|FCFA|CFA)\b")
_DATE_FORMATS = {
    "DMY": ("%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y"),
    "MDY": ("%m/%d/%Y", "%m-%d-%Y", "%m.%d.%Y"),
    "YMD": ("%Y/%m/%d", "%Y-%m-%d", "%Y.%m.%d"),
}
_DATE_HEADERS = {
    "date",
    "date operation",
    "date de operation",
    "date d operation",
    "date valeur",
    "date de valeur",
    "transaction date",
    "date transaction",
    "date de transaction",
    "booking date",
    "operation date",
    "date comptable",
    "value date",
}
_LABEL_HEADERS = {
    "label",
    "description",
    "libelle",
    "libelle operation",
    "libelle de operation",
    "libelle d operation",
    "motif",
    "narration",
    "details",
    "detail operation",
    "transaction",
    "reference",
    "reference operation",
    "intitule",
    "intitule operation",
    "beneficiaire",
    "payee",
    "merchant",
}
_AMOUNT_HEADERS = {"amount", "montant", "transaction amount", "value"}
_DEBIT_HEADERS = {"debit", "debit amount", "withdrawal", "withdraw", "sortie"}
_CREDIT_HEADERS = {"credit", "credit amount", "deposit", "versement", "entree"}
_DIRECTION_HEADERS = {"direction", "sens", "type", "nature"}
_IN_WORDS = {"in", "credit", "cr", "entrée", "entree", "recette", "income"}
_OUT_WORDS = {
    "out",
    "debit",
    "dr",
    "sortie",
    "dépense",
    "depense",
    "expense",
    "withdrawal",
}


def _normalize_header(value: object) -> str:
    """Normalise les accents et séparateurs d'un en-tête de colonne."""
    text = unicodedata.normalize("NFKD", str(value or ""))
    ascii_text = "".join(char for char in text if not unicodedata.combining(char))
    return re.sub(r"[^a-z0-9]+", " ", ascii_text.casefold()).strip()


def _detect_format(payload: ParseStatementIn, content: bytes) -> StatementFormat:
    """Détermine et vérifie le format déclaré par MIME, extension et signature."""
    mime_type = payload.mime_type.casefold().split(";", maxsplit=1)[0].strip()
    suffix = PurePath(payload.filename).suffix.casefold()
    by_mime = (
        "csv"
        if mime_type in _CSV_MIMES
        else "xlsx"
        if mime_type in _XLSX_MIMES
        else "pdf"
        if mime_type in _PDF_MIMES
        else None
    )
    by_suffix = (
        "csv"
        if suffix in {".csv", ".txt"}
        else "xlsx"
        if suffix == ".xlsx"
        else "pdf"
        if suffix == ".pdf"
        else None
    )
    detected = by_mime or by_suffix
    if detected is None or (by_mime and by_suffix and by_mime != by_suffix):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Le relevé doit être un fichier CSV, XLSX ou PDF cohérent avec son nom.",
        )

    signatures = {
        "csv": not content.startswith((b"%PDF-", b"PK\x03\x04")),
        "xlsx": content.startswith(b"PK\x03\x04"),
        "pdf": content.startswith(b"%PDF-"),
    }
    if not signatures[detected]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La signature binaire ne correspond pas au format du relevé.",
        )
    if detected == "csv":
        return "csv"
    if detected == "xlsx":
        return "xlsx"
    if detected == "pdf":
        return "pdf"
    raise HTTPException(
        status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
        detail="Le format du relevé n'est pas pris en charge.",
    )


def _read_csv(content: bytes) -> tuple[list[Sequence[object]], list[str]]:
    """Lit un CSV en UTF-8 ou Windows-1252 avec détection prudente du séparateur."""
    warnings: list[str] = []
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = content.decode("cp1252")
        except UnicodeDecodeError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="L'encodage du CSV n'est pas reconnu.",
            ) from error
        warnings.append("Encodage Windows-1252 détecté; vérifiez les libellés.")

    sample = text[:8192]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
        warnings.append(
            "Le séparateur CSV n'a pas pu être déterminé; la virgule a été utilisée."
        )
    try:
        rows: list[Sequence[object]] = []
        reader = csv.reader(io.StringIO(text, newline=""), dialect)
        for row in itertools.islice(reader, settings.statement_max_rows + 31):
            rows.append(tuple(row))
    except csv.Error as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="La structure CSV est invalide.",
        ) from error
    return rows[: settings.statement_max_rows + 31], warnings


def _read_xlsx(content: bytes) -> tuple[list[Sequence[object]], list[str]]:
    """Lit la première feuille d'un classeur sans exécuter de formules."""
    warnings: list[str] = []
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            expanded_size = sum(entry.file_size for entry in archive.infolist())
            if expanded_size > settings.statement_max_xlsx_uncompressed_bytes:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Le classeur XLSX décompressé dépasse la taille maximale.",
                )
            if any(
                entry.compress_size > 0 and entry.file_size / entry.compress_size > 200
                for entry in archive.infolist()
            ):
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Le taux de compression du classeur XLSX est excessif.",
                )
        workbook = load_workbook(
            io.BytesIO(content),
            read_only=True,
            data_only=True,
        )
    except (InvalidFileException, OSError, ValueError, zipfile.BadZipFile) as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Le classeur XLSX est invalide ou endommagé.",
        ) from error

    try:
        if not workbook.worksheets:
            return [], ["Le classeur ne contient aucune feuille."]
        if len(workbook.worksheets) > 1:
            warnings.append(
                "Seule la première feuille visible du classeur a été analysée."
            )
        sheet = next(
            (
                worksheet
                for worksheet in workbook.worksheets
                if worksheet.sheet_state == "visible"
            ),
            workbook.worksheets[0],
        )
        rows: list[Sequence[object]] = []
        for row in sheet.iter_rows(
            values_only=True,
            max_row=settings.statement_max_rows + 31,
        ):
            rows.append(tuple(row))
        return rows, warnings
    finally:
        workbook.close()


def _read_pdf(content: bytes) -> tuple[list[Sequence[object]], list[str]]:
    """Extrait les tableaux texte d'un nombre limité de pages PDF."""
    rows: list[Sequence[object]] = []
    warnings: list[str] = []
    try:
        with pdfplumber.open(io.BytesIO(content)) as pdf:
            if len(pdf.pages) > settings.statement_max_pdf_pages:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Le PDF contient trop de pages pour une analyse interactive.",
                )
            for page in pdf.pages:
                page_start = len(rows)
                for table in page.extract_tables() or []:
                    rows.extend(
                        tuple(cell if cell is not None else "" for cell in row)
                        for row in table
                    )
                if len(rows) == page_start:
                    text = page.extract_text(layout=True) or ""
                    rows.extend(
                        tuple(re.split(r"\s{2,}", line.strip()))
                        for line in text.splitlines()
                        if line.strip()
                    )
                if len(rows) > settings.statement_max_rows + 31:
                    break
    except (OSError, PdfminerException, ValueError) as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Le PDF est invalide ou ne peut pas être extrait.",
        ) from error
    if not rows:
        warnings.append(
            "Aucun tableau texte n'a été détecté; les PDF scannés doivent être OCRisés."
        )
    return rows[: settings.statement_max_rows + 31], warnings


def _find_column(headers: list[str], aliases: set[str]) -> int | None:
    """Retrouve une colonne par en-tête normalisé ou alias explicite."""
    for index, header in enumerate(headers):
        if header in aliases or any(
            header.startswith(alias + " ") or header.endswith(" " + alias)
            for alias in aliases
        ):
            return index
    return None


def _find_header(
    rows: Sequence[Sequence[object]],
) -> tuple[int, dict[str, int]] | None:
    """Cherche un en-tête qui contient date, libellé et montant ou débit/crédit."""
    for row_index, row in enumerate(rows[:30]):
        headers = [_normalize_header(cell) for cell in row]
        columns = {
            "date": _find_column(headers, _DATE_HEADERS),
            "label": _find_column(headers, _LABEL_HEADERS),
            "amount": _find_column(headers, _AMOUNT_HEADERS),
            "debit": _find_column(headers, _DEBIT_HEADERS),
            "credit": _find_column(headers, _CREDIT_HEADERS),
            "direction": _find_column(headers, _DIRECTION_HEADERS),
        }
        if (
            columns["date"] is not None
            and columns["label"] is not None
            and (
                columns["amount"] is not None
                or columns["debit"] is not None
                or columns["credit"] is not None
            )
        ):
            return row_index, {
                key: value for key, value in columns.items() if value is not None
            }
    return None


def _cell(row: Sequence[object], index: int | None) -> object:
    """Retourne une cellule si l'index existe, sinon une chaîne vide."""
    return row[index] if index is not None and index < len(row) else ""


def _parse_date(value: object, date_format: str | None) -> tuple[date | None, bool]:
    """Interprète les dates ISO et locales; signale les dates DMY/MDY ambiguës."""
    if isinstance(value, datetime):
        return value.date(), False
    if isinstance(value, date):
        return value, False
    if isinstance(value, (int, float)):
        try:
            converted = from_excel(value)
        except (OverflowError, TypeError, ValueError):
            return None, False
        return (
            (converted.date(), False)
            if isinstance(converted, datetime)
            else (None, False)
        )

    text = str(value or "").strip()
    if not text:
        return None, False
    try:
        return date.fromisoformat(text[:10]), False
    except ValueError:
        pass

    formats: tuple[str, ...] = _DATE_FORMATS.get(date_format or "DMY", ())
    ambiguous = False
    if not date_format:
        parts = re.fullmatch(r"(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})", text)
        ambiguous = bool(
            parts
            and int(parts.group(1)) <= 12
            and int(parts.group(2)) <= 12
            and parts.group(1) != parts.group(2)
        )
        formats = (*_DATE_FORMATS["DMY"], *_DATE_FORMATS["MDY"])
    for pattern in formats:
        try:
            return datetime.strptime(text, pattern).date(), ambiguous
        except ValueError:
            continue
    return None, ambiguous


def _parse_amount(value: object) -> tuple[Decimal | None, bool]:
    """Normalise un nombre localisé et retourne son signe d'origine."""
    if isinstance(value, bool) or value is None:
        return None, False
    if isinstance(value, (int, float, Decimal)):
        try:
            amount = Decimal(str(value))
        except InvalidOperation:
            return None, False
        return (amount, amount < 0) if amount.is_finite() else (None, False)

    text = str(value).strip().replace("\u00a0", "").replace("\u202f", "")
    if not text:
        return None, False
    negative = text.startswith("-") or (text.startswith("(") and text.endswith(")"))
    cleaned = re.sub(r"[^0-9,.'+-]", "", text).replace("'", "")
    cleaned = cleaned.replace("(", "").replace(")", "")
    if not cleaned:
        return None, False
    if "," in cleaned and "." in cleaned:
        decimal_separator = "," if cleaned.rfind(",") > cleaned.rfind(".") else "."
        thousands_separator = "." if decimal_separator == "," else ","
        cleaned = cleaned.replace(thousands_separator, "")
        cleaned = cleaned.replace(decimal_separator, ".")
    elif "," in cleaned or "." in cleaned:
        separator = "," if "," in cleaned else "."
        parts = cleaned.split(separator)
        if len(parts) > 2 or (len(parts[-1]) == 3 and parts[0].lstrip("+-")):
            cleaned = "".join(parts)
        else:
            cleaned = ".".join(parts)
    try:
        amount = Decimal(cleaned)
    except InvalidOperation:
        return None, False
    if not amount.is_finite():
        return None, False
    negative = negative or amount < 0
    return abs(amount), negative


def _direction(value: object) -> Direction | None:
    """Normalise les libellés de sens de transaction connus."""
    normalized = _normalize_header(value)
    if normalized in _IN_WORDS:
        return "in"
    if normalized in _OUT_WORDS:
        return "out"
    return None


def _fingerprint(
    transaction_date: date,
    amount: Decimal,
    label: str,
    direction: str,
    currency: str | None,
) -> str:
    """Construit une empreinte stable sur les champs normalisés de la ligne."""
    canonical = json.dumps(
        [
            transaction_date.isoformat(),
            format(amount, "f"),
            re.sub(r"\s+", " ", label).casefold(),
            direction,
            currency,
        ],
        ensure_ascii=False,
        separators=(",", ":"),
    )
    return "sha256:" + hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _currency(
    payload: ParseStatementIn,
    rows: Sequence[Sequence[object]],
) -> str | None:
    """Utilise la devise fournie par NestJS ou la détecte explicitement dans le relevé."""
    if payload.currency:
        return payload.currency
    text = " ".join(str(cell) for row in rows[:30] for cell in row)
    match = _CURRENCY_PATTERN.search(text)
    if not match:
        return None
    currency = match.group(1).upper()
    return "XAF" if currency in {"CFA", "FCFA"} else currency


def parse_statement(payload: ParseStatementIn) -> ParseStatementOut:
    """Parse un relevé avec limites de ressources et sans persister les propositions."""
    content = decode_document(payload.content_base64)
    detected_format = _detect_format(payload, content)
    rows, input_warnings = {
        "csv": _read_csv,
        "xlsx": _read_xlsx,
        "pdf": _read_pdf,
    }[detected_format](content)
    warnings = [
        "Toutes les lignes proposées doivent être vérifiées avant toute importation.",
        *input_warnings,
    ]
    header = _find_header(rows)
    currency = _currency(payload, rows)

    if header is None:
        warnings.append(
            "Aucun en-tête date/libellé/montant reconnu; aucune ligne n'a été proposée."
        )
        return ParseStatementOut(
            detectedFormat=detected_format,
            currency=currency,
            warnings=list(dict.fromkeys(warnings))[:100],
        )

    header_index, columns = header
    visible_headers = [
        str(value).strip()[:100] for value in rows[header_index] if str(value).strip()
    ][:100]
    proposals: list[StatementProposal] = []
    invalid_rows = 0
    ambiguous_dates = 0
    duplicate_fingerprints = 0
    seen_fingerprints: set[str] = set()

    for row in rows[header_index + 1 : settings.statement_max_rows + header_index + 1]:
        if not any(str(value or "").strip() for value in row):
            continue
        transaction_date, ambiguous = _parse_date(
            _cell(row, columns.get("date")),
            payload.date_format,
        )
        ambiguous_dates += int(ambiguous)
        label = re.sub(r"\s+", " ", str(_cell(row, columns.get("label")) or "")).strip()
        if not transaction_date or not label:
            invalid_rows += 1
            continue

        debit, _ = _parse_amount(_cell(row, columns.get("debit")))
        credit, _ = _parse_amount(_cell(row, columns.get("credit")))
        amount: Decimal | None = None
        direction: Direction | None = None
        if debit is not None or credit is not None:
            if debit is not None and debit > 0 and credit is not None and credit > 0:
                invalid_rows += 1
                continue
            if debit is not None and debit > 0:
                amount, direction = debit, "out"
            elif credit is not None and credit > 0:
                amount, direction = credit, "in"
            elif debit is not None:
                amount, direction = debit, "out"
            elif credit is not None:
                amount, direction = credit, "in"
            else:
                amount, direction = None, None
        else:
            amount, negative = _parse_amount(_cell(row, columns.get("amount")))
            direction = _direction(_cell(row, columns.get("direction")))
            if direction is None and amount is not None:
                direction = "out" if negative else "in"

        if amount is None or amount <= 0 or direction is None or len(label) > 500:
            invalid_rows += 1
            continue
        fingerprint = _fingerprint(
            transaction_date,
            amount,
            label,
            direction,
            currency,
        )
        if fingerprint in seen_fingerprints:
            duplicate_fingerprints += 1
        seen_fingerprints.add(fingerprint)
        proposals.append(
            StatementProposal(
                date=transaction_date,
                label=label,
                amount=format(amount, "f"),
                direction=direction,
                fingerprint=fingerprint,
            )
        )

    if not currency:
        warnings.append("La devise n'a pas été fournie ni reconnue dans le relevé.")
    if invalid_rows:
        warnings.append(
            f"{invalid_rows} ligne(s) ont été ignorées faute de champs fiables."
        )
    if ambiguous_dates:
        warnings.append(
            f"{ambiguous_dates} date(s) peuvent être ambiguës; le format jour/mois a été supposé."
        )
    if duplicate_fingerprints:
        warnings.append(
            f"{duplicate_fingerprints} ligne(s) partagent une empreinte identique; "
            "elles restent proposées pour validation."
        )
    if len(rows) > settings.statement_max_rows + 30:
        warnings.append(
            f"L'analyse a été limitée à {settings.statement_max_rows} lignes de données."
        )
    if columns.get("amount") is not None and columns.get("direction") is None:
        warnings.append(
            "Le sens de certaines opérations est déduit du signe du montant; vérifiez-le."
        )

    return ParseStatementOut(
        detectedFormat=detected_format,
        columns=visible_headers,
        currency=currency,
        proposals=proposals,
        warnings=list(dict.fromkeys(warnings))[:100],
    )
