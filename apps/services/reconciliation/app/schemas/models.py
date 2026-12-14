"""Strict request and response models for reconciliation."""

from __future__ import annotations

import re
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

MAX_DUPLICATE_ENTRIES = 500
MAX_DUPLICATE_PAIRS = 50_000
MAX_MATCH_CANDIDATES = 500

_AMOUNT_PATTERN = re.compile(r"^-?(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$")
_CURRENCY_PATTERN = re.compile(r"^[A-Z]{3}$")
_LABEL = Annotated[str, StringConstraints(min_length=1, max_length=500)]
_AmountString = Annotated[str, StringConstraints(min_length=1, max_length=20)]
_Currency = Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")]
_EntryStatus = Literal["draft", "validated", "corrected", "cancelled"]
_EntryKind = Literal["income", "expense"]


class ContractModel(BaseModel):
    """Reject unknown fields and keep JSON field names compatible with NestJS."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)


class AccountTransactionIn(ContractModel):
    id: UUID
    financial_account_id: UUID = Field(alias="financialAccountId")
    occurred_on: date = Field(alias="occurredOn")
    amount: _AmountString
    currency: _Currency
    description: _LABEL
    match_status: Literal["unmatched", "matched", "ignored"] = Field(
        alias="matchStatus"
    )

    @field_validator("amount")
    @classmethod
    def validate_signed_amount(cls, value: str) -> str:
        if not _AMOUNT_PATTERN.fullmatch(value):
            raise ValueError("amount must be a decimal string with at most two places")
        if Decimal(value) == 0:
            raise ValueError("transaction amount must not be zero")
        return value

    @field_validator("description")
    @classmethod
    def description_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("description must not be blank")
        return value


class AccountingEntryIn(ContractModel):
    id: UUID
    entry_number: Annotated[str, StringConstraints(min_length=1, max_length=100)] = (
        Field(alias="entryNumber")
    )
    entry_date: date = Field(alias="entryDate")
    amount: _AmountString
    currency: _Currency
    kind: _EntryKind
    description: _LABEL
    party_id: UUID | None = Field(alias="partyId")
    status: _EntryStatus

    @field_validator("amount")
    @classmethod
    def validate_positive_amount(cls, value: str) -> str:
        if not _AMOUNT_PATTERN.fullmatch(value) or value.startswith("-"):
            raise ValueError("entry amount must be a positive decimal string")
        if Decimal(value) <= 0:
            raise ValueError("entry amount must be greater than zero")
        return value

    @field_validator("description")
    @classmethod
    def description_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("description must not be blank")
        return value


class MatchIn(ContractModel):
    transaction: AccountTransactionIn
    candidates: list[AccountingEntryIn] = Field(max_length=MAX_MATCH_CANDIDATES)
    max_results: int = Field(default=20, alias="maxResults", ge=1, le=100)

    @model_validator(mode="after")
    def candidate_ids_must_be_unique(self) -> MatchIn:
        ids = [candidate.id for candidate in self.candidates]
        if len(ids) != len(set(ids)):
            raise ValueError("candidate entry IDs must be unique")
        return self


class DuplicateEntryIn(AccountingEntryIn):
    pass


class DuplicatesIn(ContractModel):
    entries: list[DuplicateEntryIn] = Field(max_length=MAX_DUPLICATE_ENTRIES)
    min_score: int = Field(default=75, alias="minScore", ge=0, le=100)

    @model_validator(mode="after")
    def validate_entries_and_pair_work(self) -> DuplicatesIn:
        ids = [entry.id for entry in self.entries]
        if len(ids) != len(set(ids)):
            raise ValueError("entry IDs must be unique")
        pair_count = len(self.entries) * (len(self.entries) - 1) // 2
        if pair_count > MAX_DUPLICATE_PAIRS:
            raise ValueError(
                f"entry count exceeds the {MAX_DUPLICATE_PAIRS}-pair work limit"
            )
        return self


class ScoreBreakdown(ContractModel):
    amount: int = Field(ge=0, le=40)
    date: int = Field(ge=0, le=25)
    label: int = Field(ge=0, le=25)
    party: int = Field(ge=0, le=5)
    direction: int = Field(ge=0, le=5)


class MatchScoreBreakdown(ContractModel):
    amount: int = Field(ge=0, le=40)
    date: int = Field(ge=0, le=25)
    label: int = Field(ge=0, le=25)
    direction: int = Field(ge=0, le=10)


class MatchCandidateOut(ContractModel):
    id: UUID
    entry_number: str = Field(alias="entryNumber")
    entry_date: date = Field(alias="entryDate")
    amount: str
    currency: str
    kind: _EntryKind
    score: int = Field(ge=0, le=100)
    threshold: int = Field(ge=0, le=100)
    eligible: bool
    score_breakdown: MatchScoreBreakdown = Field(alias="scoreBreakdown")
    reasons: list[str]


class MatchOut(ContractModel):
    transaction_id: UUID = Field(alias="transactionId")
    candidates: list[MatchCandidateOut]
    threshold: int = Field(ge=0, le=100)


class DuplicateEntryRefOut(ContractModel):
    id: UUID
    entry_number: str = Field(alias="entryNumber")
    entry_date: date = Field(alias="entryDate")
    status: _EntryStatus
    description: str


class DuplicateGroupOut(ContractModel):
    kind: _EntryKind
    amount: str
    currency: str
    party_id: UUID | None = Field(alias="partyId")
    count: int = Field(ge=2)
    entries: list[DuplicateEntryRefOut]
    score: int = Field(ge=0, le=100)
    threshold: int = Field(ge=0, le=100)
    score_breakdown: ScoreBreakdown = Field(alias="scoreBreakdown")
    reasons: list[str]


class DuplicatesOut(ContractModel):
    groups: list[DuplicateGroupOut]
    total_groups: int = Field(alias="totalGroups", ge=0)
    total_entries: int = Field(alias="totalEntries", ge=0)
