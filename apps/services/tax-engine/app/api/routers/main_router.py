"""Stateless tax calculation and formula test-case endpoints."""

from decimal import ROUND_HALF_UP, Decimal

from app.core.security import verify_signature
from app.schemas.models import (
    CalculateIn,
    CalculateOut,
    RunTestCasesIn,
    RunTestCasesOut,
    TestCaseResult,
)
from app.services.core_service import (
    FormulaError,
    Service,
    _format,
    evaluate_formula,
    parse_expected_amount,
    parse_expected_metric,
)
from fastapi import APIRouter, Depends, HTTPException, status

router = APIRouter()
service = Service()
EXPECTED_AMOUNT_KEYS = (
    "tax_amount",
    "total_amount",
    "amount",
    "total_ttc",
    "employee_amount",
    "employer_amount",
    "acompte",
)
EXPECTED_METRIC_KEYS = ("rate", "effective_rate")


@router.post(
    "/v1/calculate",
    response_model=CalculateOut,
    dependencies=[Depends(verify_signature)],
)
async def v1_calculate(payload: CalculateIn) -> CalculateOut:
    """Evaluate one supported formula without persisting its proposal."""
    result = await service.execute(payload)
    return CalculateOut.model_validate(result)


@router.post(
    "/v1/run-test-cases",
    response_model=RunTestCasesOut,
    dependencies=[Depends(verify_signature)],
)
def v1_run_test_cases(payload: RunTestCasesIn) -> RunTestCasesOut:
    """Evaluate the supplied cases and compare rounded amounts."""
    results: list[TestCaseResult] = []
    try:
        for case in payload.test_cases:
            if "amount" not in case.expected:
                raise FormulaError("Each expected object must contain 'amount'.")
            expected = parse_expected_amount(case.expected["amount"])
            actual_amount, actual_amounts, explanation = evaluate_formula(
                payload.formula, case.inputs
            )
            passed = True
            for key, expected_value in case.expected.items():
                if key == "_primaryAmountKey":
                    continue
                if key == "amount":
                    matches = parse_expected_amount(expected_value) == actual_amount
                    passed = matches and passed
                    continue
                if key not in actual_amounts:
                    raise FormulaError(
                        f"Expected output {key!r} is not produced by this formula."
                    )
                if key in EXPECTED_AMOUNT_KEYS:
                    matches = (
                        parse_expected_amount(expected_value) == actual_amounts[key]
                    )
                elif key in EXPECTED_METRIC_KEYS:
                    expected_metric = parse_expected_metric(expected_value)
                    quantum = Decimal(1).scaleb(expected_metric.as_tuple().exponent)
                    matches = expected_metric == actual_amounts[key].quantize(
                        quantum, rounding=ROUND_HALF_UP
                    )
                else:
                    raise FormulaError(f"Expected output {key!r} is unsupported.")
                passed = matches and passed
            primary_key = case.expected.get("_primaryAmountKey", "amount")
            if not isinstance(primary_key, str) or (
                primary_key != "amount" and primary_key not in actual_amounts
            ):
                raise FormulaError("The primary expected amount is not produced.")
            actual_primary_amount = (
                actual_amount
                if primary_key == "amount"
                else actual_amounts[primary_key]
            )
            results.append(
                TestCaseResult(
                    name=case.name,
                    passed=passed,
                    expectedAmount=_format(expected),
                    actualAmount=_format(actual_primary_amount),
                    actualOutputs={
                        key: _format(value) for key, value in actual_amounts.items()
                    },
                    explanation=explanation,
                )
            )
    except FormulaError as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(error),
        ) from error
    return RunTestCasesOut(
        ruleVersion=payload.rule_version,
        total=len(results),
        passed=sum(result.passed for result in results),
        results=results,
    )
