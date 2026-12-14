"""Strict inter-service contracts for deterministic tax-rule evaluation."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True, strict=True)


class CalculateIn(StrictModel):
    formula: dict[str, Any]
    inputs: dict[str, Any]
    rule_version: int = Field(alias="ruleVersion", ge=1)


class CalculateOut(StrictModel):
    amount: str
    outputs: dict[str, str]
    explanation: list[dict[str, str]]
    rule_version: int = Field(alias="ruleVersion", ge=1)


class TestCaseIn(StrictModel):
    name: str = Field(min_length=1, max_length=120)
    inputs: dict[str, Any]
    expected: dict[str, Any]


class RunTestCasesIn(StrictModel):
    formula: dict[str, Any]
    test_cases: list[TestCaseIn] = Field(
        alias="testCases", min_length=1, max_length=100
    )
    rule_version: int = Field(alias="ruleVersion", ge=1)


class TestCaseResult(StrictModel):
    name: str
    passed: bool
    expected_amount: str = Field(alias="expectedAmount")
    actual_amount: str = Field(alias="actualAmount")
    actual_outputs: dict[str, str] = Field(alias="actualOutputs")
    explanation: list[dict[str, str]]


class RunTestCasesOut(StrictModel):
    rule_version: int = Field(alias="ruleVersion", ge=1)
    total: int = Field(ge=1, le=100)
    passed: int = Field(ge=0, le=100)
    results: list[TestCaseResult]
