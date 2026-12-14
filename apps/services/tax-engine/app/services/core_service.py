"""Bounded Decimal-only evaluator for persisted structured tax rule JSON."""

from decimal import ROUND_HALF_UP, Decimal, InvalidOperation, localcontext
from typing import Any

from fastapi import HTTPException, status

MAX_DEPTH = 16
MAX_STEPS = 256
MAX_ABS_INPUT = Decimal(1000000000000000)
MAX_RESULT = Decimal("9999999999999999.99")
CENT = Decimal("0.01")


class FormulaError(ValueError):
    """A formula or its inputs are invalid or outside the supported DSL."""


def _decimal(value: Any, label: str) -> Decimal:
    if isinstance(value, bool) or not isinstance(value, (str, int, float, Decimal)):
        raise FormulaError(f"{label} must be a decimal number.")
    text = str(value)
    if len(text) > 64:
        raise FormulaError(f"{label} exceeds the supported precision.")
    try:
        number = Decimal(text)
    except InvalidOperation as error:
        raise FormulaError(f"{label} must be a decimal number.") from error
    if not number.is_finite() or abs(number) > MAX_ABS_INPUT:
        raise FormulaError(f"{label} is outside the supported magnitude.")
    exponent = number.as_tuple().exponent
    if (
        len(number.as_tuple().digits) > 28
        or not isinstance(exponent, int)
        or abs(exponent) > 18
    ):
        raise FormulaError(f"{label} exceeds the supported precision.")
    return number


def _format(number: Decimal) -> str:
    return format(number, "f")


def parse_expected_amount(value: Any) -> Decimal:
    """Parse and round a persisted test-case expected amount."""
    try:
        return _decimal(value, "Expected amount").quantize(CENT, rounding=ROUND_HALF_UP)
    except InvalidOperation as error:
        raise FormulaError("Expected amount cannot be represented safely.") from error


def parse_expected_metric(value: Any) -> Decimal:
    """Parse a persisted non-currency metric without losing its declared scale."""
    return _decimal(value, "Expected metric")


def _rate_fraction(value: Any, label: str) -> Decimal:
    rate = _decimal(value, label)
    return rate / Decimal(100) if abs(rate) > 1 else rate


def evaluate_formula(
    formula: dict[str, Any], inputs: dict[str, Any]
) -> tuple[Decimal, dict[str, Decimal], list[dict[str, str]]]:
    """Evaluate the supported rule types or arithmetic expression tree."""
    if not isinstance(formula, dict) or not formula:
        raise FormulaError("Formula must be a non-empty JSON object.")
    if not isinstance(inputs, dict):
        raise FormulaError("Inputs must be a JSON object.")
    if len(inputs) > MAX_STEPS or any(
        not isinstance(key, str) or not key or len(key) > 128 for key in inputs
    ):
        raise FormulaError("Inputs exceed the supported number or length of fields.")
    values: dict[str, Decimal] = {}
    for key, value in inputs.items():
        if key == "country_code":
            if (
                not isinstance(value, str)
                or len(value) != 2
                or not value.isalpha()
                or not value.isascii()
            ):
                raise FormulaError("Input 'country_code' must be an ISO alpha-2 code.")
            continue
        values[key] = _decimal(value, f"Input {key!r}")
    steps: list[dict[str, str]] = []
    component_amounts: dict[str, Decimal] = {}
    output_metrics: dict[str, Decimal] = {}
    count = 0

    def evaluate(node: Any, depth: int) -> Decimal:
        nonlocal count
        count += 1
        if count > MAX_STEPS:
            raise FormulaError("Formula exceeds the maximum evaluation steps.")
        if depth > MAX_DEPTH:
            raise FormulaError("Formula exceeds the maximum nesting depth.")
        if not isinstance(node, dict):
            return _decimal(node, "Formula value")

        if "type" in node:
            rule_type = node.get("type")
            if rule_type == "percentage":
                allowed = {
                    "type",
                    "base",
                    "total_rate",
                    "employee_rate",
                    "employer_rate",
                    "ceiling_monthly",
                    "ceiling_annual",
                    "period",
                    "currency",
                    "note",
                }
                if set(node) - allowed:
                    raise FormulaError(
                        "Percentage formula contains unsupported fields."
                    )
                base_key = node.get("base", "gross_salary")
                if not isinstance(base_key, str) or not base_key:
                    raise FormulaError(
                        "Percentage formula requires a valid base input."
                    )
                if base_key not in values:
                    raise FormulaError(f"Required input {base_key!r} is missing.")
                period = node.get("period", "monthly")
                if period not in {"monthly", "annual"}:
                    raise FormulaError("Percentage period must be monthly or annual.")

                employee_rate = (
                    _rate_fraction(node["employee_rate"], "Employee rate")
                    if "employee_rate" in node
                    else None
                )
                employer_rate = (
                    _rate_fraction(node["employer_rate"], "Employer rate")
                    if "employer_rate" in node
                    else None
                )
                if "total_rate" in node:
                    total_rate = _rate_fraction(node["total_rate"], "Total rate")
                elif employee_rate is not None and employer_rate is not None:
                    total_rate = employee_rate + employer_rate
                else:
                    raise FormulaError(
                        "Percentage formula requires total_rate or both contribution rates."
                    )
                if (
                    total_rate < 0
                    or (employee_rate is not None and employee_rate < 0)
                    or (employer_rate is not None and employer_rate < 0)
                ):
                    raise FormulaError("Percentage rates cannot be negative.")

                base = values[base_key]
                output_metrics["base"] = base
                output_metrics["rate"] = total_rate
                if base_key == "amount_ht":
                    output_metrics["total_ttc_base"] = base
                ceiling_key = (
                    "ceiling_annual" if period == "annual" else "ceiling_monthly"
                )
                ceiling = node.get(ceiling_key)
                if ceiling is not None:
                    maximum_base = _decimal(ceiling, "Percentage ceiling")
                    if maximum_base < 0:
                        raise FormulaError("Percentage ceiling cannot be negative.")
                    base = min(base, maximum_base)

                with localcontext() as context:
                    context.prec = 40
                    result = base * total_rate
                    for key, rate in (
                        ("employee_amount", employee_rate),
                        ("employer_amount", employer_rate),
                    ):
                        if rate is None:
                            continue
                        component = (base * rate).quantize(CENT, rounding=ROUND_HALF_UP)
                        if not component.is_finite() or component > MAX_RESULT:
                            raise FormulaError(
                                f"{key} exceeds the supported magnitude."
                            )
                        component_amounts[key] = component
                        steps.append(
                            {
                                "step": str(len(steps) + 1),
                                "operation": key,
                                "description": f"Apply the contribution rate to input {base_key}.",
                                "value": _format(component),
                            }
                        )
                steps.append(
                    {
                        "step": str(len(steps) + 1),
                        "operation": "percentage",
                        "description": f"Apply the total contribution rate to input {base_key}.",
                        "value": _format(result),
                    }
                )
                return result
            if rule_type == "progressive":
                allowed = {"type", "base", "currency", "period", "brackets"}
                if set(node) - allowed:
                    raise FormulaError(
                        "Progressive formula contains unsupported fields."
                    )
                base_key = node.get("base", "taxable_income")
                if not isinstance(base_key, str) or not base_key:
                    raise FormulaError(
                        "Progressive formula requires a valid base input."
                    )
                if base_key not in values:
                    raise FormulaError(f"Required input {base_key!r} is missing.")
                period = node.get("period", "annual")
                if period not in {"monthly", "annual"}:
                    raise FormulaError("Progressive period must be monthly or annual.")
                brackets = node.get("brackets")
                if not isinstance(brackets, list) or not brackets:
                    raise FormulaError(
                        "Progressive formula requires a non-empty bracket list."
                    )
                if len(steps) + len(brackets) + 2 > MAX_STEPS:
                    raise FormulaError(
                        "Progressive formula exceeds the maximum explanation steps."
                    )

                base = values[base_key]
                if base < 0:
                    raise FormulaError("Progressive base cannot be negative.")
                output_metrics["base"] = base
                progressive_total = Decimal(0)
                expected_lower = Decimal(0)

                for index, bracket in enumerate(brackets):
                    if not isinstance(bracket, dict) or set(bracket) - {
                        "from",
                        "to",
                        "rate",
                        "fixed",
                    }:
                        raise FormulaError(
                            "Progressive bracket contains unsupported fields."
                        )
                    if "from" not in bracket or "to" not in bracket:
                        raise FormulaError(
                            "Progressive bracket requires 'from' and 'to'."
                        )
                    has_rate = "rate" in bracket
                    has_fixed = "fixed" in bracket
                    if has_rate == has_fixed:
                        raise FormulaError(
                            "Progressive bracket requires exactly one of 'rate' or 'fixed'."
                        )

                    lower = _decimal(bracket["from"], "Progressive bracket lower bound")
                    upper = (
                        None
                        if bracket["to"] is None
                        else _decimal(bracket["to"], "Progressive bracket upper bound")
                    )
                    if lower != expected_lower or lower < 0:
                        raise FormulaError(
                            "Progressive brackets must be ordered, contiguous, and start at zero."
                        )
                    if upper is not None and upper <= lower:
                        raise FormulaError(
                            "Progressive bracket upper bounds must exceed lower bounds."
                        )
                    if (index == len(brackets) - 1) != (upper is None):
                        raise FormulaError(
                            "Only the final progressive bracket may have an unbounded upper limit."
                        )

                    taxable_slice = max(
                        Decimal(0),
                        min(base, upper) - lower if upper is not None else base - lower,
                    )
                    bracket_amount = Decimal(0)
                    if taxable_slice > 0:
                        if has_rate:
                            rate = _rate_fraction(bracket["rate"], "Progressive rate")
                            if rate < 0:
                                raise FormulaError(
                                    "Progressive rates cannot be negative."
                                )
                            bracket_amount = taxable_slice * rate
                        else:
                            bracket_amount = _decimal(
                                bracket["fixed"], "Progressive fixed amount"
                            )
                            if bracket_amount < 0:
                                raise FormulaError(
                                    "Progressive fixed amounts cannot be negative."
                                )
                        progressive_total += bracket_amount
                        steps.append(
                            {
                                "step": str(len(steps) + 1),
                                "operation": "progressive_bracket",
                                "description": (
                                    f"Apply bracket {index + 1} to input {base_key}."
                                ),
                                "value": _format(bracket_amount),
                            }
                        )
                    expected_lower = upper

                steps.append(
                    {
                        "step": str(len(steps) + 1),
                        "operation": "progressive",
                        "description": f"Apply the progressive scale to input {base_key}.",
                        "value": _format(progressive_total),
                    }
                )
                return progressive_total
            if rule_type not in {"rate_on_base", "rate"}:
                raise FormulaError(f"Unsupported tax formula type: {rule_type!r}.")
            rate_key = "rate_percent" if rule_type == "rate_on_base" else "rate"
            if set(node) - {"type", "base", rate_key, "demonstration"}:
                raise FormulaError("Rate formula contains unsupported fields.")
            if "demonstration" in node and not isinstance(node["demonstration"], bool):
                raise FormulaError("Rate formula 'demonstration' must be boolean.")
            base_key = node.get("base")
            if not isinstance(base_key, str) or not base_key:
                raise FormulaError("Rate formula requires a non-empty base input name.")
            if base_key not in values:
                raise FormulaError(f"Required input {base_key!r} is missing.")
            if rate_key not in node:
                raise FormulaError(f"Rate formula requires {rate_key!r}.")
            rate = _decimal(node[rate_key], "Formula rate")
            output_metrics["base"] = values[base_key]
            output_metrics["rate"] = rate / Decimal(100)
            if base_key == "amount_ht":
                output_metrics["total_ttc_base"] = values[base_key]
            with localcontext() as context:
                context.prec = 40
                result = values[base_key] * rate / Decimal(100)
            steps.append(
                {
                    "step": str(len(steps) + 1),
                    "operation": "rate",
                    "description": f"Apply {_format(rate)}% to input {base_key}.",
                    "value": _format(result),
                }
            )
            return result

        operation = node.get("op")
        if operation == "input":
            if set(node) != {"op", "name"}:
                raise FormulaError("Input expression requires only 'name'.")
            name = node.get("name")
            if not isinstance(name, str) or name not in values:
                raise FormulaError(f"Required input {name!r} is missing.")
            return values[name]
        if operation == "constant":
            if set(node) != {"op", "value"}:
                raise FormulaError("Constant expression requires only 'value'.")
            if "value" not in node:
                raise FormulaError("Constant expression requires 'value'.")
            return _decimal(node["value"], "Formula constant")

        if operation in {"add", "subtract", "multiply", "divide", "min", "max"}:
            if "args" in node:
                if set(node) != {"op", "args"}:
                    raise FormulaError(
                        f"Operation {operation!r} contains unsupported fields."
                    )
                args = node["args"]
                if not isinstance(args, list) or not args or len(args) > MAX_STEPS:
                    raise FormulaError(f"Operation {operation!r} requires 1..256 args.")
                numbers = [evaluate(arg, depth + 1) for arg in args]
            else:
                if set(node) != {"op", "left", "right"}:
                    raise FormulaError(
                        f"Operation {operation!r} requires left and right."
                    )
                if "left" not in node or "right" not in node:
                    raise FormulaError(
                        f"Operation {operation!r} requires left and right."
                    )
                numbers = [
                    evaluate(node["left"], depth + 1),
                    evaluate(node["right"], depth + 1),
                ]
            with localcontext() as context:
                context.prec = 40
                if operation == "add":
                    result = sum(numbers, Decimal(0))
                elif operation == "subtract":
                    result = numbers[0]
                    for number in numbers[1:]:
                        result -= number
                elif operation == "multiply":
                    result = Decimal(1)
                    for number in numbers:
                        result *= number
                elif operation == "divide":
                    if len(numbers) != 2:
                        raise FormulaError("Division requires exactly two operands.")
                    if numbers[1] == 0:
                        raise FormulaError("Division by zero is not allowed.")
                    result = numbers[0] / numbers[1]
                elif operation == "min":
                    result = min(numbers)
                else:
                    result = max(numbers)
            steps.append(
                {
                    "step": str(len(steps) + 1),
                    "operation": str(operation),
                    "description": f"Apply {operation} to {len(numbers)} operand(s).",
                    "value": _format(result),
                }
            )
            return result

        if operation == "round":
            if set(node) - {"op", "value", "places"}:
                raise FormulaError("Round expression contains unsupported fields.")
            if "value" not in node:
                raise FormulaError("Round expression requires 'value'.")
            places = node.get("places", 2)
            if (
                isinstance(places, bool)
                or not isinstance(places, int)
                or not 0 <= places <= 6
            ):
                raise FormulaError("Round places must be an integer from 0 to 6.")
            value = evaluate(node["value"], depth + 1)
            quantum = Decimal(1).scaleb(-places)
            result = value.quantize(quantum, rounding=ROUND_HALF_UP)
            steps.append(
                {
                    "step": str(len(steps) + 1),
                    "operation": "round",
                    "description": f"Round to {places} decimal place(s), half up.",
                    "value": _format(result),
                }
            )
            return result

        raise FormulaError(f"Unsupported formula expression: {operation!r}.")

    try:
        with localcontext() as context:
            context.prec = 40
            raw_result = evaluate(formula, 1)
            result = raw_result.quantize(CENT, rounding=ROUND_HALF_UP)
    except (InvalidOperation, ArithmeticError) as error:
        raise FormulaError("Formula result cannot be represented safely.") from error
    if not result.is_finite() or result < 0 or result > MAX_RESULT:
        raise FormulaError("Formula result exceeds the supported magnitude.")
    steps.append(
        {
            "step": str(len(steps) + 1),
            "operation": "result",
            "description": "Round the final amount to two decimal places, half up.",
            "value": _format(result),
        }
    )
    amounts: dict[str, Decimal] = {}
    formula_type = formula.get("type")
    if formula_type == "percentage":
        base_key = formula.get("base")
        if base_key == "monthly_turnover":
            amounts["acompte"] = result
        elif base_key == "amount_ht":
            amounts["tax_amount"] = result
            total_ttc_base = output_metrics.get("total_ttc_base")
            if total_ttc_base is not None:
                amounts["total_ttc"] = (total_ttc_base + result).quantize(
                    CENT, rounding=ROUND_HALF_UP
                )
        elif base_key in {"taxable_income", "taxable_profit", "annual_result"}:
            amounts["tax_amount"] = result
        else:
            amounts["total_amount"] = result
            amounts.update(component_amounts)
        if "rate" in output_metrics:
            amounts["rate"] = output_metrics["rate"]
    elif formula_type == "progressive":
        amounts["tax_amount"] = result
        base = output_metrics.get("base")
        if base:
            amounts["effective_rate"] = result / base
    elif formula_type in {"rate", "rate_on_base"}:
        if formula.get("base") == "monthly_turnover":
            amounts["acompte"] = result
        else:
            amounts["tax_amount"] = result
            total_ttc_base = output_metrics.get("total_ttc_base")
            if total_ttc_base is not None:
                amounts["total_ttc"] = (total_ttc_base + result).quantize(
                    CENT, rounding=ROUND_HALF_UP
                )
        if "rate" in output_metrics:
            amounts["rate"] = output_metrics["rate"]
    if not amounts:
        amounts["amount"] = result
    return result, amounts, steps


class Service:
    """Service boundary used by the API; no database or persistence access."""

    async def execute(self, payload: Any) -> dict[str, Any]:
        try:
            amount, outputs, explanation = evaluate_formula(
                payload.formula, payload.inputs
            )
        except FormulaError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=str(error),
            ) from error
        return {
            "amount": _format(amount),
            "outputs": {key: _format(value) for key, value in outputs.items()},
            "explanation": explanation,
            "ruleVersion": payload.rule_version,
        }
