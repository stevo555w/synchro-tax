"""Schémas Pydantic des contrats appelés par l'API NestJS."""

from datetime import date as Date
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Sha256Hex = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
UuidString = Annotated[
    str,
    StringConstraints(
        pattern=(
            r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-"
            r"[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$"
        )
    ),
]
DecimalString = Annotated[
    str, StringConstraints(pattern=r"^\d+(?:\.\d+)?$", max_length=80)
]


class ContractModel(BaseModel):
    """Base stricte pour éviter d'ignorer des champs inattendus."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class ScanDocumentIn(ContractModel):
    """Demande la mise en file d'un scan après upload dans Supabase Storage."""

    document_id: UuidString = Field(alias="documentId")
    organization_id: UuidString = Field(alias="organizationId")
    storage_key: str = Field(alias="storageKey", min_length=1, max_length=512)
    mime_type: str = Field(
        alias="mimeType",
        min_length=3,
        max_length=127,
        pattern=r"^[a-z]+/[a-z0-9.+-]+$",
    )
    sha256: Sha256Hex
    kind: str = Field(min_length=1, max_length=64)


class ScanDocumentOut(ContractModel):
    """Confirmation de mise en file du travail antivirus."""

    accepted: Literal[True]
    job_id: str | None = Field(default=None, alias="jobId")


class ExtractReceiptIn(ContractModel):
    """Octets base64 du justificatif transmis à l'OCR."""

    document_id: UuidString = Field(alias="documentId")
    mime_type: str = Field(
        alias="mimeType",
        min_length=3,
        max_length=127,
        pattern=r"^[a-z]+/[a-z0-9.+-]+$",
    )
    kind: str = Field(min_length=1, max_length=64)
    content_base64: str = Field(
        alias="contentBase64", min_length=4, max_length=14_000_000
    )


class ExtractedReceiptLine(ContractModel):
    """Ligne proposée par l'OCR, non comptabilisée automatiquement."""

    description: str = Field(min_length=1, max_length=500)
    quantity: DecimalString | None = None
    unit_price: DecimalString | None = Field(default=None, alias="unitPrice")
    amount: DecimalString | None = None
    tax_rate: DecimalString | None = Field(default=None, alias="taxRate")


class ExtractReceiptOut(ContractModel):
    """Propositions structurées à confirmer par l'utilisateur."""

    document_id: UuidString | None = Field(default=None, alias="documentId")
    amount: DecimalString | None = None
    currency: Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")] | None = None
    date: Date | None = None
    supplier_name: str | None = Field(
        default=None,
        alias="supplierName",
        max_length=255,
    )
    supplier_niu: str | None = Field(
        default=None,
        alias="supplierNiu",
        max_length=100,
    )
    lines: list[ExtractedReceiptLine] = Field(default_factory=list, max_length=500)
    confidence: float | None = Field(default=None, ge=0, le=1)
    warnings: list[Annotated[str, StringConstraints(max_length=500)]] = Field(
        default_factory=list,
        max_length=100,
    )


class ParseStatementIn(ContractModel):
    """Relevé fourni par NestJS pour proposer des lignes normalisées."""

    content_base64: str = Field(
        alias="contentBase64",
        min_length=4,
        max_length=14_000_000,
    )
    filename: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(alias="mimeType", min_length=3, max_length=127)
    currency: Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")] | None = None
    date_format: Literal["DMY", "MDY", "YMD"] | None = Field(
        default=None,
        alias="dateFormat",
    )


class StatementProposal(ContractModel):
    """Ligne bancaire normalisée proposée, jamais écrite par ce service."""

    date: Date
    label: str = Field(min_length=1, max_length=500)
    amount: DecimalString
    direction: Literal["in", "out"]
    fingerprint: Annotated[str, StringConstraints(pattern=r"^sha256:[0-9a-f]{64}$")]


class ParseStatementOut(ContractModel):
    """Format détecté, aperçu des colonnes et propositions à valider."""

    detected_format: Literal["csv", "xlsx", "pdf"] = Field(alias="detectedFormat")
    columns: list[str] = Field(default_factory=list, max_length=100)
    currency: Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")] | None = None
    proposals: list[StatementProposal] = Field(default_factory=list, max_length=5000)
    warnings: list[Annotated[str, StringConstraints(max_length=500)]] = Field(
        default_factory=list,
        max_length=100,
    )


class RequestTimestampIn(ContractModel):
    """Demande un horodatage RFC 3161 d'une empreinte, jamais du fichier."""

    document_id: UuidString = Field(alias="documentId")
    sha256: Sha256Hex
    hash_algorithm: Literal["sha256"] = Field(alias="hashAlgorithm")


class TimestampOut(ContractModel):
    """Jeton d'horodatage RFC 3161 prêt à être persisté par NestJS."""

    authority: str = Field(min_length=1, max_length=255)
    hash_algorithm: Literal["sha256"] = Field(alias="hashAlgorithm")
    token_base64: str = Field(alias="tokenBase64", min_length=4, max_length=90_000)
    stamped_at: datetime = Field(alias="stampedAt")


class VerifyTimestampIn(ContractModel):
    """Vérifie un jeton RFC 3161 avec son empreinte connue."""

    document_id: UuidString = Field(alias="documentId")
    sha256: Sha256Hex
    authority: str = Field(min_length=1, max_length=255)
    token_base64: str = Field(alias="tokenBase64", min_length=4, max_length=90_000)


class VerifyTimestampOut(ContractModel):
    """Résultat de vérification cryptographique."""

    valid: bool
    verified_at: datetime | None = Field(default=None, alias="verifiedAt")
