"""Contract, security, and output-format tests; no network or database access."""

import hashlib
import json
import time
import unicodedata
from collections.abc import Generator
from io import BytesIO
from typing import Any
from uuid import UUID

import pytest
from app.core.config import settings
from app.core.security import create_signature
from app.main import MAX_REQUEST_BODY_BYTES, app
from app.schemas.models import DeclarationCaseSummary
from app.services import core_service
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from pypdf import PdfReader

SECRET = "test-service-hmac-secret-with-at-least-32-bytes"
INVOICE_ID = "123e4567-e89b-42d3-a456-426614174000"


@pytest.fixture
def api_client(monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    monkeypatch.setattr(settings, "service_hmac_secret", SECRET)
    with TestClient(app) as client:
        yield client


def signed_headers(path: str, body: bytes, **extra: str) -> dict[str, str]:
    timestamp = str(int(time.time()))
    return {
        "Content-Type": "application/json",
        "X-Service-Timestamp": timestamp,
        "X-Signature": create_signature(SECRET, timestamp, path, body),
        "Idempotency-Key": "render-operation-01",
        **extra,
    }


def post_signed(
    client: TestClient,
    path: str,
    payload: dict[str, Any],
) -> Any:
    body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    return client.post(path, content=body, headers=signed_headers(path, body))


def invoice_payload(locale: str = "fr") -> dict[str, Any]:
    return {
        "locale": locale,
        "id": INVOICE_ID,
        "docType": "invoice",
        "number": "INV-2026-001",
        "status": "issued",
        "issueDate": "2026-12-01",
        "dueDate": "2026-12-31",
        "currency": "XAF",
        "subtotal": "1000.00",
        "taxTotal": "190.00",
        "total": "1190.00",
        "notes": "Thank you",
        "issuer": {
            "name": "Issuer & Sons",
            "address": "1 Rue Principale",
            "city": "Douala",
            "niu": "A123456789012",
        },
        "party": {"name": "Customer", "email": "customer@example.test"},
        "lines": [
            {
                "position": 1,
                "description": "Professional services",
                "quantity": "1.0000",
                "unitPrice": "1000.0000",
                "discountAmount": "0.00",
                "taxRatePercent": "19.0000",
                "lineNet": "1000.00",
                "lineTax": "190.00",
            }
        ],
    }


def test_health_is_public(api_client: TestClient) -> None:
    response = api_client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert api_client.get("/docs").status_code == 404
    assert api_client.get("/openapi.json").status_code == 404


def test_startup_requires_a_32_character_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "service_hmac_secret", "too-short")
    with pytest.raises(RuntimeError, match="SERVICE_HMAC_SECRET"), TestClient(app):
        pass


def test_invoice_requires_hmac_and_exact_body(api_client: TestClient) -> None:
    path = "/v1/render/invoice"
    payload = invoice_payload()
    body = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
    headers = signed_headers(path, body)

    assert api_client.post(path, content=body).status_code == 401
    tampered = api_client.post(path, content=body + b" ", headers=headers)
    assert tampered.status_code == 401


def test_signature_requires_idempotency_key_and_fresh_timestamp(
    api_client: TestClient,
) -> None:
    path = "/v1/render/invoice"
    body = json.dumps(invoice_payload(), separators=(",", ":")).encode()
    headers = signed_headers(path, body, **{"Idempotency-Key": "short"})
    assert api_client.post(path, content=body, headers=headers).status_code == 400

    old_timestamp = str(int(time.time()) - 301)
    old_headers = signed_headers(path, body, **{"X-Service-Timestamp": old_timestamp})
    old_headers["X-Signature"] = create_signature(SECRET, old_timestamp, path, body)
    assert api_client.post(path, content=body, headers=old_headers).status_code == 401


@pytest.mark.parametrize(
    ("locale", "expected"),
    [
        ("fr", "Facture"),
        ("en", "Invoice"),
        ("es", "Factura"),
        ("pt", "Fatura"),
        ("ar", "فاتورة"),
    ],
)
def test_invoice_pdf_is_localized_and_extractable(
    api_client: TestClient,
    locale: str,
    expected: str,
) -> None:
    response = post_signed(api_client, "/v1/render/invoice", invoice_payload(locale))

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"].endswith(
        f'invoice-{UUID(INVOICE_ID).hex}.pdf"'
    )
    assert response.headers["x-sha256"] == hashlib.sha256(response.content).hexdigest()
    extracted = "\n".join(
        page.extract_text() or "" for page in PdfReader(BytesIO(response.content)).pages
    )
    extracted = unicodedata.normalize("NFKC", extracted).replace("\x00", "")
    assert expected in extracted
    assert "INV-2026-001" in extracted
    assert "Professional services" in extracted
    assert "Issuer & Sons" in extracted


def test_arabic_rendering_requires_an_available_font(
    api_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(core_service, "_registered_arabic_font", lambda: (None, None))
    payload = invoice_payload("ar")
    response = post_signed(api_client, "/v1/render/invoice", payload)

    assert response.status_code == 503
    assert "no usable Arabic font" in response.json()["detail"]
    assert core_service._font_pair("en") == ("Helvetica", "Helvetica-Bold")


def test_receipt_pdf_contains_receipt_and_sandbox_mark(api_client: TestClient) -> None:
    payload = {
        "locale": "en",
        "id": "123e4567-e89b-42d3-a456-426614174001",
        "receiptNumber": "RCT-2026-001",
        "paymentAttemptId": "123e4567-e89b-42d3-a456-426614174002",
        "providerReceiptReference": "PROVIDER-77",
        "amount": "1250.00",
        "currency": "XAF",
        "paymentMethod": "mobile_money",
        "isSandbox": True,
        "issuedAt": "2026-12-01T10:00:00Z",
        "issuer": {"name": "Issuer"},
    }
    response = post_signed(api_client, "/v1/render/receipt", payload)
    extracted = "\n".join(
        page.extract_text() or "" for page in PdfReader(BytesIO(response.content)).pages
    )

    assert response.status_code == 200
    assert "Payment receipt" in extracted
    assert "RCT-2026-001" in extracted
    assert "Mobile money" in extracted
    assert "TEST PAYMENT" in extracted


def test_invoice_formats_supplied_totals_without_recalculating(
    api_client: TestClient,
) -> None:
    payload = invoice_payload()
    payload["total"] = "1234.56"
    response = post_signed(api_client, "/v1/render/invoice", payload)
    extracted = "\n".join(
        page.extract_text() or "" for page in PdfReader(BytesIO(response.content)).pages
    )

    assert response.status_code == 200
    assert "1,234.56 XAF" in extracted
    assert "1,190.00 XAF" not in extracted


def test_declaration_reference_accepts_maximum_database_length() -> None:
    declaration = DeclarationCaseSummary.model_validate(
        {
            "reference": "ABCDE-2026-123456",
            "status": "draft",
            "kind": "original",
            "isSandbox": False,
            "reviewRequired": False,
        }
    )

    assert len(declaration.reference) == 17


def test_declaration_summary_pdf_uses_schema_fields(api_client: TestClient) -> None:
    payload = {
        "locale": "en",
        "declarationCase": {
            "reference": "VAT-2026-001",
            "status": "submitted",
            "kind": "amending",
            "isSandbox": False,
            "reviewRequired": False,
            "amendsDeclarationId": "123e4567-e89b-42d3-a456-426614174003",
            "amendmentReason": "Corrected taxable base",
            "taxAuthorityId": "123e4567-e89b-42d3-a456-426614174004",
            "fiscalYearId": "123e4567-e89b-42d3-a456-426614174005",
            "submittedAt": "2026-11-30T12:00:00Z",
            "externalReference": "TAX-AUTH-44",
        },
        "obligation": {
            "periodStart": "2026-10-01",
            "periodEnd": "2026-10-31",
            "dueDate": "2026-11-15",
            "status": "completed",
            "label": "Monthly VAT",
        },
        "calculation": {
            "periodStart": "2026-10-01",
            "periodEnd": "2026-10-31",
            "resultAmount": "125.00",
            "currency": "XAF",
            "isOfficial": True,
            "isDemonstration": False,
            "calculatedAt": "2026-11-02T10:00:00Z",
        },
    }
    response = post_signed(api_client, "/v1/render/declaration", payload)
    extracted = "\n".join(
        page.extract_text() or "" for page in PdfReader(BytesIO(response.content)).pages
    )

    assert response.status_code == 200
    assert "Declaration summary" in extracted
    assert "VAT-2026-001" in extracted
    assert "Amending" in extracted
    assert "Corrected taxable base" in extracted
    assert "TAX-AUTH-44" in extracted
    assert "125.00 XAF" in extracted


def test_accepted_declaration_requires_confirmation_proof(
    api_client: TestClient,
) -> None:
    payload = {
        "declarationCase": {
            "reference": "VAT-2026-002",
            "status": "accepted",
            "kind": "original",
            "isSandbox": False,
            "reviewRequired": False,
            "submittedAt": "2026-11-30T12:00:00Z",
        },
        "obligation": {
            "periodStart": "2026-10-01",
            "periodEnd": "2026-10-31",
            "dueDate": "2026-11-15",
            "status": "completed",
        },
        "calculation": {
            "periodStart": "2026-10-01",
            "periodEnd": "2026-10-31",
            "resultAmount": "125.00",
            "currency": "XAF",
            "isOfficial": True,
            "isDemonstration": False,
            "calculatedAt": "2026-11-02T10:00:00Z",
        },
    }

    assert post_signed(api_client, "/v1/render/declaration", payload).status_code == 422


def test_xlsx_preserves_cells_and_stores_strings_as_text(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/export/table",
        {
            "format": "xlsx",
            "locale": "en",
            "title": "Payment report",
            "fileName": "payment-report",
            "columns": ["Reference", "Amount", "Formula"],
            "rows": [["PAY-2026-01", 1250.0, '=HYPERLINK("https://invalid", "click")']],
        },
    )
    worksheet = load_workbook(BytesIO(response.content), read_only=False).active
    assert worksheet is not None
    assert worksheet["A1"].value == "Reference"
    assert worksheet["A2"].value == "PAY-2026-01"
    assert worksheet["B2"].value == 1250.0
    assert worksheet["C2"].value.startswith("'=")
    assert worksheet["C2"].data_type == "s"
    assert response.headers["content-disposition"].endswith('"payment-report.xlsx"')
    assert response.headers["x-sha256"] == hashlib.sha256(response.content).hexdigest()


def test_generic_pdf_export_is_binary_and_extractable(api_client: TestClient) -> None:
    response = post_signed(
        api_client,
        "/v1/export/table",
        {
            "format": "pdf",
            "locale": "pt",
            "title": "Relatório de pagamentos",
            "columns": ["Referência", "Valor"],
            "rows": [["PAY-2026-01", "1250.00 XAF"]],
        },
    )
    extracted = "\n".join(
        page.extract_text() or "" for page in PdfReader(BytesIO(response.content)).pages
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == "application/pdf"
    assert "Relatório de pagamentos" in extracted
    assert "PAY-2026-01" in extracted


def test_csv_neutralizes_formulas_but_preserves_negative_numbers(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/export/table",
        {
            "format": "csv",
            "title": "Formula safety",
            "columns": ["Formula", "Number", "Whitespace"],
            "rows": [["=1+1", -10, " \t@SUM(A1:A2)"]],
        },
    )

    assert response.status_code == 200
    assert response.content.decode() == (
        "Formula,Number,Whitespace\r\n'=1+1,-10,' \t@SUM(A1:A2)\r\n"
    )


def test_export_contract_caps_rows_and_request_bytes(api_client: TestClient) -> None:
    oversized_rows = {
        "format": "csv",
        "title": "Too many rows",
        "columns": ["A"],
        "rows": [[] for _ in range(5001)],
    }
    assert (
        post_signed(api_client, "/v1/export/table", oversized_rows).status_code == 422
    )

    oversized_pdf = {
        "format": "pdf",
        "title": "Too many PDF rows",
        "columns": ["A"],
        "rows": [["x"] for _ in range(2501)],
    }
    assert post_signed(api_client, "/v1/export/table", oversized_pdf).status_code == 422

    oversized_body = b" " * (MAX_REQUEST_BODY_BYTES + 1)
    path = "/v1/render/invoice"
    assert (
        api_client.post(
            path,
            content=oversized_body,
            headers=signed_headers(path, oversized_body),
        ).status_code
        == 413
    )


def test_export_caps_output_bytes(
    api_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(core_service, "MAX_OUTPUT_BYTES", 10)
    response = post_signed(
        api_client,
        "/v1/export/table",
        {
            "format": "csv",
            "title": "Too large",
            "columns": ["A"],
            "rows": [["a value that exceeds ten bytes"]],
        },
    )
    assert response.status_code == 413


def test_unknown_fields_and_mismatched_table_rows_are_rejected(
    api_client: TestClient,
) -> None:
    payload = {
        "format": "csv",
        "title": "Invalid rows",
        "columns": ["A", "B"],
        "rows": [["only one"]],
        "html": "<script>alert(1)</script>",
    }
    assert post_signed(api_client, "/v1/export/table", payload).status_code == 422
