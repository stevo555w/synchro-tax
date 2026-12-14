"""Contract tests for formula evaluation, input bounds, and service HMAC."""

import json
import time
from typing import Any

import pytest
from app.core.config import settings
from app.core.security import create_signature
from app.main import app
from fastapi.testclient import TestClient

SECRET = "test-service-hmac-secret-with-at-least-32-bytes"


@pytest.fixture
def api_client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(settings, "service_hmac_secret", SECRET)
    with TestClient(app) as client:
        yield client


def signed_headers(path: str, body: bytes, **extra: str) -> dict[str, str]:
    timestamp = str(int(time.time()))
    return {
        "Content-Type": "application/json",
        "X-Service-Timestamp": timestamp,
        "X-Signature": create_signature(SECRET, timestamp, path, body),
        "Idempotency-Key": "tax-operation-01",
        **extra,
    }


def post_signed(client: TestClient, path: str, payload: dict[str, Any]):
    body = json.dumps(payload, separators=(",", ":")).encode()
    return client.post(path, content=body, headers=signed_headers(path, body))


def test_health_is_public(api_client: TestClient) -> None:
    response = api_client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_startup_rejects_missing_or_short_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for secret in ("", "short", "é" * 15):
        monkeypatch.setattr(settings, "service_hmac_secret", secret)
        with pytest.raises(RuntimeError, match="SERVICE_HMAC_SECRET"), TestClient(app):
            pass


def test_request_body_limit_rejects_oversized_body(api_client: TestClient) -> None:
    response = api_client.post(
        "/v1/calculate",
        content=b" " * (512 * 1024 + 1),
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 413


def test_calculate_supports_migration_formula_and_passes_version(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/calculate",
        {
            "ruleVersion": 7,
            "formula": {
                "type": "rate_on_base",
                "base": "validated_income",
                "rate_percent": "2",
                "demonstration": True,
            },
            "inputs": {"country_code": "CM", "validated_income": "1234.56"},
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["ruleVersion"] == 7
    assert result["amount"] == "24.69"
    assert result["outputs"] == {"tax_amount": "24.69", "rate": "0.02"}
    assert "effective_rate" not in result["outputs"]
    assert "total_amount" not in result["outputs"]
    assert "acompte" not in result["outputs"]
    assert [step["operation"] for step in result["explanation"]] == [
        "rate",
        "result",
    ]


def test_decimal_half_up_rounding_is_exact(api_client: TestClient) -> None:
    response = post_signed(
        api_client,
        "/v1/calculate",
        {
            "ruleVersion": 1,
            "formula": {"op": "constant", "value": "1.005"},
            "inputs": {},
        },
    )
    assert response.status_code == 200
    assert response.json()["amount"] == "1.01"
    assert response.json()["outputs"] == {"amount": "1.01"}


def test_calculate_returns_contribution_outputs(api_client: TestClient) -> None:
    response = post_signed(
        api_client,
        "/v1/calculate",
        {
            "ruleVersion": 1,
            "formula": {
                "type": "percentage",
                "total_rate": 0.162,
                "employee_rate": 0.042,
                "employer_rate": 0.12,
                "ceiling_monthly": 750000,
            },
            "inputs": {"country_code": "CM", "gross_salary": "5000000"},
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["amount"] == "121500.00"
    assert result["outputs"]["total_amount"] == "121500.00"
    assert result["outputs"]["employee_amount"] == "31500.00"
    assert result["outputs"]["employer_amount"] == "90000.00"
    assert result["outputs"]["rate"] == "0.162"
    assert "amount" not in result["outputs"]
    assert "effective_rate" not in result["outputs"]
    assert "tax_amount" not in result["outputs"]
    assert "acompte" not in result["outputs"]


def test_calculate_returns_vat_total_output(api_client: TestClient) -> None:
    response = post_signed(
        api_client,
        "/v1/calculate",
        {
            "ruleVersion": 1,
            "formula": {
                "type": "rate_on_base",
                "base": "amount_ht",
                "rate_percent": "19.25",
            },
            "inputs": {"country_code": "CM", "amount_ht": "100000"},
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["amount"] == "19250.00"
    assert result["outputs"]["total_ttc"] == "119250.00"
    assert list(result["outputs"]) == ["tax_amount", "total_ttc", "rate"]


def test_calculate_returns_acompte_for_monthly_turnover_base(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/calculate",
        {
            "ruleVersion": 1,
            "formula": {
                "type": "rate_on_base",
                "base": "monthly_turnover",
                "rate_percent": "2",
            },
            "inputs": {"country_code": "CM", "monthly_turnover": "10000000"},
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["amount"] == "200000.00"
    assert list(result["outputs"]) == ["acompte", "rate"]


@pytest.mark.parametrize(
    "formula",
    [
        {"type": "statement"},
        {"type": "rate_on_base", "base": "missing", "rate_percent": "2"},
        {"type": "rate", "base": "income", "rate": "fixture"},
        {"op": "execute", "value": "1 + 1"},
    ],
)
def test_unsupported_or_invalid_formula_is_rejected(
    api_client: TestClient, formula: dict[str, Any]
) -> None:
    response = post_signed(
        api_client,
        "/v1/calculate",
        {"ruleVersion": 1, "formula": formula, "inputs": {"income": "10"}},
    )
    assert response.status_code == 422


def test_deep_formula_is_rejected(api_client: TestClient) -> None:
    formula: dict[str, Any] = {"op": "constant", "value": "1"}
    for _ in range(17):
        formula = {"op": "round", "value": formula, "places": 2}
    response = post_signed(
        api_client,
        "/v1/calculate",
        {"ruleVersion": 1, "formula": formula, "inputs": {}},
    )
    assert response.status_code == 422


def test_input_magnitude_is_bounded(api_client: TestClient) -> None:
    response = post_signed(
        api_client,
        "/v1/calculate",
        {
            "ruleVersion": 1,
            "formula": {"op": "input", "name": "income"},
            "inputs": {"income": "1000000000000001"},
        },
    )
    assert response.status_code == 422


def test_calculate_rejects_invalid_country_metadata(api_client: TestClient) -> None:
    response = post_signed(
        api_client,
        "/v1/calculate",
        {
            "ruleVersion": 1,
            "formula": {"op": "input", "name": "income"},
            "inputs": {"country_code": "CMM", "income": "10"},
        },
    )
    assert response.status_code == 422


def test_run_test_cases_compares_expected_amounts(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/run-test-cases",
        {
            "ruleVersion": 3,
            "formula": {
                "type": "rate_on_base",
                "base": "validated_income",
                "rate_percent": "2",
            },
            "testCases": [
                {
                    "name": "expected match",
                    "inputs": {"validated_income": "1000"},
                    "expected": {"amount": "20.00"},
                },
                {
                    "name": "expected mismatch",
                    "inputs": {"validated_income": "500"},
                    "expected": {"amount": "9"},
                },
            ],
        },
    )
    assert response.status_code == 200
    result = response.json()
    assert result["ruleVersion"] == 3
    assert (result["total"], result["passed"]) == (2, 1)
    assert [case["passed"] for case in result["results"]] == [True, False]
    assert [case["actualAmount"] for case in result["results"]] == ["20.00", "10.00"]
    assert result["results"][0]["actualOutputs"] == {
        "tax_amount": "20.00",
        "rate": "0.02",
    }


def test_percentage_contribution_case_compares_total_and_components(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/run-test-cases",
        {
            "ruleVersion": 1,
            "formula": {
                "type": "percentage",
                "total_rate": 0.162,
                "employee_rate": 0.042,
                "employer_rate": 0.12,
                "ceiling_monthly": 750000,
                "currency": "XAF",
            },
            "testCases": [
                {
                    "name": "CNPS Cameroun",
                    "inputs": {"country_code": "CM", "gross_salary": 500000},
                    "expected": {
                        "total_amount": 81000,
                        "employee_amount": 21000,
                        "employer_amount": 60000,
                        "amount": "81000",
                        "_primaryAmountKey": "total_amount",
                    },
                },
                {
                    "name": "monthly ceiling applied",
                    "inputs": {"country_code": "CM", "gross_salary": 1000000},
                    "expected": {
                        "total_amount": 121500,
                        "employee_amount": 31500,
                        "employer_amount": 90000,
                        "amount": "121500",
                        "_primaryAmountKey": "total_amount",
                    },
                },
            ],
        },
    )

    assert response.status_code == 200
    result = response.json()
    assert result["passed"] == 2
    assert all(case["passed"] for case in result["results"])
    assert result["results"][0]["expectedAmount"] == "81000.00"
    assert result["results"][0]["actualAmount"] == "81000.00"
    assert result["results"][0]["actualOutputs"] == {
        "total_amount": "81000.00",
        "employee_amount": "21000.00",
        "employer_amount": "60000.00",
        "rate": "0.162",
    }


def test_percentage_contribution_case_fails_on_component_mismatch(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/run-test-cases",
        {
            "ruleVersion": 1,
            "formula": {
                "type": "percentage",
                "total_rate": 0.162,
                "employee_rate": 0.042,
                "employer_rate": 0.12,
            },
            "testCases": [
                {
                    "name": "incorrect employer amount",
                    "inputs": {"country_code": "CM", "gross_salary": 500000},
                    "expected": {
                        "total_amount": 81000,
                        "employee_amount": 21000,
                        "employer_amount": 60001,
                        "amount": "81000",
                        "_primaryAmountKey": "total_amount",
                    },
                }
            ],
        },
    )

    assert response.status_code == 200
    assert response.json()["results"][0]["passed"] is False


def test_percentage_formula_compares_tax_rate_and_inclusive_total(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/run-test-cases",
        {
            "ruleVersion": 1,
            "formula": {
                "type": "percentage",
                "base": "amount_ht",
                "total_rate": 0.1925,
            },
            "testCases": [
                {
                    "name": "TVA Cameroun",
                    "inputs": {"country_code": "CM", "amount_ht": 100000},
                    "expected": {
                        "amount": "19250",
                        "tax_amount": 19250,
                        "total_ttc": 119250,
                        "rate": 0.1925,
                    },
                }
            ],
        },
    )

    assert response.status_code == 200
    result = response.json()
    assert result["passed"] == 1
    assert result["results"][0]["passed"] is True
    assert result["results"][0]["actualAmount"] == "19250.00"


def test_percentage_formula_compares_advance_payment_output(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/run-test-cases",
        {
            "ruleVersion": 1,
            "formula": {
                "type": "percentage",
                "base": "monthly_turnover",
                "total_rate": 0.02,
            },
            "testCases": [
                {
                    "name": "IS advance Cameroon",
                    "inputs": {"country_code": "CM", "monthly_turnover": 10000000},
                    "expected": {
                        "amount": "200000",
                        "acompte": 200000,
                        "rate": 0.02,
                    },
                }
            ],
        },
    )

    assert response.status_code == 200
    result = response.json()
    assert result["passed"] == 1
    assert result["results"][0]["passed"] is True
    assert result["results"][0]["actualAmount"] == "200000.00"


def test_percentage_formula_compares_annual_corporate_tax_output(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/run-test-cases",
        {
            "ruleVersion": 1,
            "formula": {
                "type": "percentage",
                "base": "taxable_profit",
                "total_rate": 0.33,
            },
            "testCases": [
                {
                    "name": "IS Cameroon",
                    "inputs": {"country_code": "CM", "taxable_profit": 10000000},
                    "expected": {
                        "amount": "3300000",
                        "tax_amount": 3300000,
                        "rate": 0.33,
                    },
                }
            ],
        },
    )

    assert response.status_code == 200
    result = response.json()
    assert result["passed"] == 1
    assert result["results"][0]["passed"] is True
    assert result["results"][0]["actualAmount"] == "3300000.00"


@pytest.mark.parametrize(
    ("country_code", "brackets", "expected_amount", "effective_rate"),
    [
        (
            "CM",
            [
                {"from": 0, "to": 2000000, "rate": 0.11},
                {"from": 2000000, "to": 3000000, "rate": 0.165},
                {"from": 3000000, "to": 5000000, "rate": 0.275},
                {"from": 5000000, "to": None, "rate": 0.385},
            ],
            "1320000",
            0.22,
        ),
        (
            "CG",
            [
                {"from": 0, "to": 615000, "fixed": 1200},
                {"from": 615000, "to": 1500000, "rate": 0.10},
                {"from": 1500000, "to": 3500000, "rate": 0.15},
                {"from": 3500000, "to": 5000000, "rate": 0.20},
                {"from": 5000000, "to": None, "rate": 0.30},
            ],
            "989700",
            0.16495,
        ),
        (
            "GA",
            [
                {"from": 0, "to": 1500000, "rate": 0},
                {"from": 1500000, "to": 3000000, "rate": 0.10},
                {"from": 3000000, "to": 6000000, "rate": 0.15},
                {"from": 6000000, "to": 12000000, "rate": 0.20},
                {"from": 12000000, "to": None, "rate": 0.25},
            ],
            "600000",
            0.10,
        ),
        (
            "TD",
            [
                {"from": 0, "to": 800000, "rate": 0},
                {"from": 800000, "to": 2000000, "rate": 0.10},
                {"from": 2000000, "to": 5000000, "rate": 0.20},
                {"from": 5000000, "to": 11200000, "rate": 0.25},
                {"from": 11200000, "to": 23200000, "rate": 0.35},
                {"from": 23200000, "to": None, "rate": 0.40},
            ],
            "970000",
            0.161667,
        ),
        (
            "CF",
            [
                {"from": 0, "to": 378000, "rate": 0},
                {"from": 378000, "to": 1680000, "rate": 0.08},
                {"from": 1680000, "to": 3360000, "rate": 0.15},
                {"from": 3360000, "to": 5040000, "rate": 0.28},
                {"from": 5040000, "to": None, "rate": 0.40},
            ],
            "1210560",
            0.20176,
        ),
        (
            "GQ",
            [
                {"from": 0, "to": 1400000, "rate": 0},
                {"from": 1400000, "to": 5000000, "rate": 0.10},
                {"from": 5000000, "to": 10000000, "rate": 0.15},
                {"from": 10000000, "to": 15000000, "rate": 0.25},
                {"from": 15000000, "to": 20000000, "rate": 0.30},
                {"from": 20000000, "to": None, "rate": 0.35},
            ],
            "510000",
            0.085,
        ),
    ],
)
def test_progressive_formula_compares_amount_and_effective_rate(
    api_client: TestClient,
    country_code: str,
    brackets: list[dict[str, Any]],
    expected_amount: str,
    effective_rate: float,
) -> None:
    response = post_signed(
        api_client,
        "/v1/run-test-cases",
        {
            "ruleVersion": 1,
            "formula": {
                "type": "progressive",
                "base": "taxable_income",
                "currency": "XAF",
                "period": "annual",
                "brackets": brackets,
            },
            "testCases": [
                {
                    "name": f"IRPP {country_code}",
                    "inputs": {
                        "country_code": country_code,
                        "taxable_income": 6000000,
                    },
                    "expected": {
                        "amount": expected_amount,
                        "tax_amount": int(expected_amount),
                        "effective_rate": effective_rate,
                    },
                }
            ],
        },
    )

    assert response.status_code == 200
    result = response.json()
    assert result["passed"] == 1
    assert result["results"][0]["passed"] is True
    assert result["results"][0]["actualAmount"] == f"{int(expected_amount):.2f}"


def test_run_test_cases_rejects_expected_outputs_it_cannot_produce(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/run-test-cases",
        {
            "ruleVersion": 1,
            "formula": {
                "type": "rate_on_base",
                "base": "income",
                "rate_percent": "2",
            },
            "testCases": [
                {
                    "name": "unknown metric",
                    "inputs": {"income": 1000},
                    "expected": {"amount": "20", "unknown_metric": 1},
                }
            ],
        },
    )

    assert response.status_code == 422


def test_test_case_count_and_strict_contract_are_enforced(
    api_client: TestClient,
) -> None:
    base = {
        "ruleVersion": 1,
        "formula": {"op": "constant", "value": "1"},
        "testCases": [{"name": "one", "inputs": {}, "expected": {"amount": "1"}}],
        "unexpected": True,
    }
    response = post_signed(api_client, "/v1/run-test-cases", base)
    assert response.status_code == 422
    base.pop("unexpected")
    base["testCases"] = base["testCases"] * 101
    response = post_signed(api_client, "/v1/run-test-cases", base)
    assert response.status_code == 422


def test_hmac_requires_signature_and_valid_idempotency_key(
    api_client: TestClient,
) -> None:
    assert api_client.post("/v1/calculate", json={}).status_code == 401
    payload = {
        "ruleVersion": 1,
        "formula": {"op": "constant", "value": "1"},
        "inputs": {},
    }
    body = json.dumps(payload, separators=(",", ":")).encode()
    headers = signed_headers("/v1/calculate", body, **{"Idempotency-Key": "short"})
    assert (
        api_client.post("/v1/calculate", content=body, headers=headers).status_code
        == 400
    )


def test_hmac_covers_exact_body_and_rejects_expired_timestamp(
    api_client: TestClient,
) -> None:
    path = "/v1/calculate"
    payload = {
        "ruleVersion": 1,
        "formula": {"op": "constant", "value": "1"},
        "inputs": {},
    }
    body = json.dumps(payload, separators=(",", ":")).encode()
    headers = signed_headers(path, body)
    assert (
        api_client.post(
            path, content=json.dumps(payload, indent=2), headers=headers
        ).status_code
        == 401
    )
    expired = str(int(time.time()) - 301)
    stale_headers = {
        "Content-Type": "application/json",
        "X-Service-Timestamp": expired,
        "X-Signature": create_signature(SECRET, expired, path, body),
        "Idempotency-Key": "tax-operation-01",
    }
    assert api_client.post(path, content=body, headers=stale_headers).status_code == 401
