"""Strict, data-only request contracts for built-in document renderers."""

import math
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    StrictFloat,
    StrictInt,
    StringConstraints,
    field_validator,
    model_validator,
)
from pydantic_core import PydanticCustomError

type Locale = Literal["fr", "en", "es", "pt", "ar"]
type Currency = Annotated[str, StringConstraints(strict=True, pattern=r"^[A-Z]{3}$")]
type ShortText = Annotated[
    str, StringConstraints(strict=True, min_length=1, max_length=250)
]
type CellText = Annotated[str, StringConstraints(strict=True, max_length=2048)]
type CellValue = CellText | StrictInt | StrictFloat | StrictBool | None


class Contract(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        validate_default=True,
    )


class PartyInfo(Contract):
    name: ShortText
    address: Annotated[str | None, Field(strict=True, max_length=1000)] = None
    city: Annotated[str | None, Field(strict=True, max_length=120)] = None
    phone: Annotated[
        str | None,
        Field(strict=True, max_length=16, pattern=r"^\+[1-9][0-9]{7,14}$"),
    ] = None
    email: Annotated[str | None, Field(strict=True, max_length=254)] = None
    niu: Annotated[
        str | None, Field(strict=True, max_length=30, pattern=r"^[A-Z0-9]{5,30}$")
    ] = None

    @field_validator("name")
    @classmethod
    def require_nonblank_name(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("name must not be blank.")
        return value

    @field_validator("email")
    @classmethod
    def require_lowercase_email(cls, value: str | None) -> str | None:
        if value is not None and value != value.lower():
            raise ValueError("email must be lowercase.")
        return value


class InvoiceLineIn(Contract):
    position: Annotated[int, Field(strict=True, ge=1, le=250)]
    description: Annotated[
        str, StringConstraints(strict=True, min_length=1, max_length=500)
    ]
    quantity: Annotated[
        Decimal, Field(gt=0, max_digits=18, decimal_places=4, allow_inf_nan=False)
    ]
    unit_price: Annotated[
        Decimal,
        Field(
            alias="unitPrice",
            ge=0,
            max_digits=18,
            decimal_places=4,
            allow_inf_nan=False,
        ),
    ]
    discount_amount: Annotated[
        Decimal,
        Field(
            alias="discountAmount",
            ge=0,
            max_digits=18,
            decimal_places=2,
            allow_inf_nan=False,
        ),
    ]
    tax_rate_percent: Annotated[
        Decimal,
        Field(
            alias="taxRatePercent",
            ge=0,
            le=100,
            max_digits=7,
            decimal_places=4,
            allow_inf_nan=False,
        ),
    ]
    line_net: Annotated[
        Decimal,
        Field(
            alias="lineNet",
            ge=0,
            max_digits=18,
            decimal_places=2,
            allow_inf_nan=False,
        ),
    ]
    line_tax: Annotated[
        Decimal,
        Field(
            alias="lineTax",
            ge=0,
            max_digits=18,
            decimal_places=2,
            allow_inf_nan=False,
        ),
    ]

    @field_validator(
        "quantity",
        "unit_price",
        "discount_amount",
        "tax_rate_percent",
        "line_net",
        "line_tax",
        mode="before",
    )
    @classmethod
    def reject_binary_floats(cls, value: object) -> object:
        if isinstance(value, (float, bool)):
            raise PydanticCustomError(
                "decimal_as_float",
                "Decimal amounts must be supplied as exact strings or integers.",
            )
        return value

    @field_validator("description")
    @classmethod
    def require_nonblank_description(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("description must not be blank.")
        return value


class InvoiceRenderIn(Contract):
    locale: Locale = "fr"
    id: UUID
    doc_type: Annotated[
        Literal["invoice", "quote", "credit_note"], Field(alias="docType")
    ]
    number: Annotated[str | None, StringConstraints(strict=True, max_length=80)] = None
    status: Literal["draft", "issued", "cancelled"]
    issue_date: Annotated[date, Field(alias="issueDate")]
    due_date: Annotated[date | None, Field(alias="dueDate")] = None
    currency: Currency
    subtotal: Annotated[
        Decimal, Field(ge=0, max_digits=18, decimal_places=2, allow_inf_nan=False)
    ]
    tax_total: Annotated[
        Decimal,
        Field(
            alias="taxTotal",
            ge=0,
            max_digits=18,
            decimal_places=2,
            allow_inf_nan=False,
        ),
    ]
    total: Annotated[
        Decimal, Field(ge=0, max_digits=18, decimal_places=2, allow_inf_nan=False)
    ]
    notes: Annotated[str | None, Field(strict=True, max_length=1000)] = None
    credited_invoice_id: Annotated[UUID | None, Field(alias="creditedInvoiceId")] = None
    issuer: PartyInfo
    party: PartyInfo
    lines: Annotated[list[InvoiceLineIn], Field(min_length=1, max_length=250)]

    @field_validator("subtotal", "tax_total", "total", mode="before")
    @classmethod
    def reject_binary_float_amounts(cls, value: object) -> object:
        if isinstance(value, (float, bool)):
            raise PydanticCustomError(
                "decimal_as_float",
                "Decimal amounts must be supplied as exact strings or integers.",
            )
        return value

    @model_validator(mode="after")
    def validate_invoice_record_constraints(self) -> "InvoiceRenderIn":
        if self.status != "draft" and self.number is None:
            raise ValueError("Issued and cancelled invoices require a number.")
        if self.due_date is not None and self.due_date < self.issue_date:
            raise ValueError("dueDate must not precede issueDate.")
        if (self.doc_type == "credit_note") != (self.credited_invoice_id is not None):
            raise ValueError("credit notes require creditedInvoiceId.")
        positions = [line.position for line in self.lines]
        if len(positions) != len(set(positions)):
            raise ValueError("line positions must be unique.")
        return self


class ReceiptRenderIn(Contract):
    locale: Locale = "fr"
    id: UUID
    receipt_number: Annotated[
        str, Field(alias="receiptNumber", strict=True, min_length=1, max_length=80)
    ]
    payment_attempt_id: Annotated[UUID, Field(alias="paymentAttemptId")]
    provider_receipt_reference: Annotated[
        str | None,
        Field(alias="providerReceiptReference", strict=True, max_length=160),
    ] = None
    amount: Annotated[
        Decimal, Field(gt=0, max_digits=18, decimal_places=2, allow_inf_nan=False)
    ]
    currency: Currency
    payment_method: Annotated[
        Literal["cash", "bank_transfer", "mobile_money", "other"] | None,
        Field(alias="paymentMethod"),
    ] = None
    is_sandbox: Annotated[StrictBool, Field(alias="isSandbox")]
    issued_at: Annotated[datetime, Field(alias="issuedAt")]
    issuer: PartyInfo

    @field_validator("amount", mode="before")
    @classmethod
    def reject_binary_float_amount(cls, value: object) -> object:
        if isinstance(value, (float, bool)):
            raise PydanticCustomError(
                "decimal_as_float",
                "Decimal amounts must be supplied as exact strings or integers.",
            )
        return value

    @field_validator("issued_at")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("issuedAt must include a timezone.")
        return value


class DeclarationCaseSummary(Contract):
    reference: Annotated[
        str,
        StringConstraints(
            strict=True,
            min_length=11,
            max_length=17,
            pattern=r"^[A-Z]{2,5}-[0-9]{4}-[0-9]{3,6}$",
        ),
    ]
    status: Literal[
        "draft",
        "prepared",
        "awaiting_review",
        "ready",
        "submitting",
        "submitted",
        "accepted",
        "rejected",
        "error",
        "cancelled",
    ]
    kind: Literal["original", "amending"]
    is_sandbox: Annotated[StrictBool, Field(alias="isSandbox")]
    review_required: Annotated[StrictBool, Field(alias="reviewRequired")]
    amends_declaration_id: Annotated[
        UUID | None, Field(alias="amendsDeclarationId")
    ] = None
    amendment_reason: Annotated[
        str | None, Field(alias="amendmentReason", strict=True, max_length=1000)
    ] = None
    tax_authority_id: Annotated[UUID | None, Field(alias="taxAuthorityId")] = None
    fiscal_year_id: Annotated[UUID | None, Field(alias="fiscalYearId")] = None
    submitted_at: Annotated[datetime | None, Field(alias="submittedAt")] = None
    external_reference: Annotated[
        str | None, Field(alias="externalReference", strict=True, max_length=160)
    ] = None
    external_confirmed_at: Annotated[
        datetime | None, Field(alias="externalConfirmedAt")
    ] = None
    confirmation_source: Annotated[
        Literal["integration", "manual_proof"] | None,
        Field(alias="confirmationSource"),
    ] = None

    @field_validator("submitted_at", "external_confirmed_at")
    @classmethod
    def require_timestamp_timezone(cls, value: datetime | None) -> datetime | None:
        if value is not None and (value.tzinfo is None or value.utcoffset() is None):
            raise ValueError("Declaration timestamps must include a timezone.")
        return value

    @model_validator(mode="after")
    def validate_status_fields(self) -> "DeclarationCaseSummary":
        if self.status in {"submitted", "accepted"} and self.submitted_at is None:
            raise ValueError("Submitted declarations require submittedAt.")
        if self.status == "accepted" and any(
            value is None
            for value in (
                self.external_reference,
                self.external_confirmed_at,
                self.confirmation_source,
            )
        ):
            raise ValueError("Accepted declarations require their confirmation proof.")
        is_amending = self.kind == "amending"
        if is_amending != (self.amends_declaration_id is not None):
            raise ValueError("Amending declarations require amendsDeclarationId.")
        if is_amending and (
            self.amendment_reason is None or len(self.amendment_reason.strip()) < 3
        ):
            raise ValueError("Amending declarations require an amendment reason.")
        return self


class ObligationSummary(Contract):
    period_start: Annotated[date, Field(alias="periodStart")]
    period_end: Annotated[date, Field(alias="periodEnd")]
    due_date: Annotated[date, Field(alias="dueDate")]
    status: Literal["open", "completed", "waived"]
    label: Annotated[str | None, Field(strict=True, max_length=250)] = None

    @model_validator(mode="after")
    def validate_period(self) -> "ObligationSummary":
        if self.period_end < self.period_start:
            raise ValueError("periodEnd must not precede periodStart.")
        return self


class CalculationSummary(Contract):
    period_start: Annotated[date, Field(alias="periodStart")]
    period_end: Annotated[date, Field(alias="periodEnd")]
    result_amount: Annotated[
        Decimal,
        Field(
            alias="resultAmount",
            ge=0,
            max_digits=18,
            decimal_places=2,
            allow_inf_nan=False,
        ),
    ]
    currency: Currency
    is_official: Annotated[StrictBool, Field(alias="isOfficial")]
    is_demonstration: Annotated[StrictBool, Field(alias="isDemonstration")]
    calculated_at: Annotated[datetime, Field(alias="calculatedAt")]

    @field_validator("calculated_at")
    @classmethod
    def require_calculation_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("calculatedAt must include a timezone.")
        return value

    @model_validator(mode="after")
    def validate_calculation_period(self) -> "CalculationSummary":
        if self.period_end < self.period_start:
            raise ValueError("The calculation period end must not precede its start.")
        return self

    @field_validator("result_amount", mode="before")
    @classmethod
    def reject_binary_float_amount(cls, value: object) -> object:
        if isinstance(value, (float, bool)):
            raise PydanticCustomError(
                "decimal_as_float",
                "Decimal amounts must be supplied as exact strings or integers.",
            )
        return value

    @model_validator(mode="after")
    def validate_official_demo_flags(self) -> "CalculationSummary":
        if self.is_official and self.is_demonstration:
            raise ValueError("A demonstration calculation cannot be official.")
        return self


class DeclarationRenderIn(Contract):
    locale: Locale = "fr"
    declaration_case: Annotated[DeclarationCaseSummary, Field(alias="declarationCase")]
    obligation: ObligationSummary
    calculation: CalculationSummary | None = None

    @model_validator(mode="after")
    def require_persisted_calculation_when_needed(self) -> "DeclarationRenderIn":
        if (
            self.declaration_case.status not in {"draft", "cancelled"}
            and self.calculation is None
        ):
            raise ValueError("This declaration status requires its stored calculation.")
        return self


class TabularExportIn(Contract):
    locale: Locale = "fr"
    export_format: Annotated[Literal["csv", "xlsx", "pdf"], Field(alias="format")]
    title: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=120)]
    file_name: Annotated[
        str,
        Field(
            alias="fileName",
            min_length=1,
            max_length=64,
            pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]*$",
        ),
    ] = "export"
    columns: Annotated[list[ShortText], Field(min_length=1, max_length=50)]
    rows: Annotated[list[list[CellValue]], Field(max_length=5000)]

    @model_validator(mode="after")
    def validate_table_shape(self) -> "TabularExportIn":
        if any(len(row) != len(self.columns) for row in self.rows):
            raise ValueError(
                "Every row must have exactly the declared number of columns."
            )
        if any(
            isinstance(value, float) and not math.isfinite(value)
            for row in self.rows
            for value in row
        ):
            raise ValueError("Floating-point export values must be finite.")
        return self
