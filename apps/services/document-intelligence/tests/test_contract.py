"""Tests de contrat HMAC, routes et propositions OCR sans appel réseau."""

import base64
import json
import time
from datetime import UTC, datetime
from io import BytesIO
from typing import Any

import pytest
from app.api.routers import main_router
from app.core.config import settings
from app.core.security import create_signature
from app.main import app
from app.schemas.models import ParseStatementIn
from app.services import core_service
from app.services.statement_parser import parse_statement
from fastapi.testclient import TestClient
from openpyxl import Workbook
from reportlab.pdfgen.canvas import Canvas

SECRET = "test-service-hmac-secret-with-at-least-32-bytes"
DOCUMENT_ID = "123e4567-e89b-42d3-a456-426614174002"
ORGANIZATION_ID = "123e4567-e89b-42d3-a456-426614174000"


class RedisStub:
    """Sous-ensemble Redis utilisé par le cache d'idempotence des tests."""

    def __init__(self) -> None:
        self.values: dict[str, bytes] = {}

    async def get(self, key: str) -> bytes | None:
        return self.values.get(key)

    async def set(
        self,
        key: str,
        value: str,
        *,
        nx: bool = False,
        ex: int | None = None,
    ) -> bool:
        del ex
        if nx and key in self.values:
            return False
        self.values[key] = value.encode()
        return True

    async def eval(
        self,
        _script: str,
        _key_count: int,
        key: str,
        _value: str,
    ) -> int:
        self.values.pop(key, None)
        return 1


@pytest.fixture
def api_client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """Crée un client avec une clé HMAC de test et sans Redis."""
    monkeypatch.setattr(settings, "service_hmac_secret", SECRET)
    monkeypatch.setattr(settings, "redis_url", "")
    with TestClient(app) as client:
        yield client


def signed_headers(path: str, body: bytes, **extra: str) -> dict[str, str]:
    """Construit les en-têtes authentifiés correspondant aux octets du test."""
    timestamp = str(int(time.time()))
    return {
        "Content-Type": "application/json",
        "X-Service-Timestamp": timestamp,
        "X-Signature": create_signature(SECRET, timestamp, path, body),
        "Idempotency-Key": "document-operation-01",
        **extra,
    }


def post_signed(
    client: TestClient,
    path: str,
    payload: dict[str, Any],
) -> Any:
    """Envoie les octets JSON exacts couverts par la signature."""
    body = json.dumps(payload, separators=(",", ":")).encode()
    return client.post(path, content=body, headers=signed_headers(path, body))


def test_health_returns_ok(api_client: TestClient) -> None:
    response = api_client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_startup_requires_a_service_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "service_hmac_secret", "")
    with pytest.raises(RuntimeError, match="SERVICE_HMAC_SECRET"), TestClient(app):
        pass


def test_signature_is_required(api_client: TestClient) -> None:
    response = api_client.post("/v1/documents/scan", json={})
    assert response.status_code == 401


def test_signature_covers_the_exact_raw_body(api_client: TestClient) -> None:
    path = "/v1/extract-receipt"
    payload = {
        "documentId": DOCUMENT_ID,
        "mimeType": "application/pdf",
        "kind": "receipt",
        "contentBase64": base64.b64encode(b"%PDF-1.7").decode(),
    }
    signed_body = json.dumps(payload, separators=(",", ":")).encode()
    headers = signed_headers(path, signed_body)
    response = api_client.post(
        path,
        content=json.dumps(payload, indent=2).encode(),
        headers=headers,
    )
    assert response.status_code == 401


def test_scan_is_queued_with_a_stable_job_id(
    api_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "supabase_url", "https://supabase.example.test")
    monkeypatch.setattr(settings, "supabase_service_role_key", "test-service-role-key")
    monkeypatch.setattr(settings, "clamav_host", "clamav")
    monkeypatch.setattr(settings, "api_callback_url", "http://api.example.test")

    class QueueStub:
        async def enqueue_job(
            self, function: str, payload: dict[str, Any], **kwargs: Any
        ):
            assert function == "scan_document_job"
            assert payload["document"]["documentId"] == DOCUMENT_ID
            assert kwargs["_job_id"] == f"document-scan:{DOCUMENT_ID}"

    api_client.app.state.arq_pool = QueueStub()
    payload = {
        "documentId": DOCUMENT_ID,
        "organizationId": ORGANIZATION_ID,
        "storageKey": f"orgs/{ORGANIZATION_ID}/docs/2026/03/{DOCUMENT_ID}",
        "mimeType": "application/pdf",
        "sha256": "a" * 64,
        "kind": "receipt",
    }
    response = post_signed(api_client, "/v1/documents/scan", payload)
    assert response.status_code == 202
    assert response.json() == {
        "accepted": True,
        "jobId": f"document-scan:{DOCUMENT_ID}",
    }


def test_scan_fails_closed_when_queue_is_not_configured(
    api_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "supabase_url", "https://supabase.example.test")
    monkeypatch.setattr(settings, "supabase_service_role_key", "test-service-role-key")
    monkeypatch.setattr(settings, "clamav_host", "clamav")
    monkeypatch.setattr(settings, "api_callback_url", "http://api.example.test")

    payload = {
        "documentId": DOCUMENT_ID,
        "organizationId": ORGANIZATION_ID,
        "storageKey": f"orgs/{ORGANIZATION_ID}/docs/2026/03/{DOCUMENT_ID}",
        "mimeType": "application/pdf",
        "sha256": "a" * 64,
        "kind": "receipt",
    }
    response = post_signed(api_client, "/v1/documents/scan", payload)
    assert response.status_code == 503


def test_scan_is_not_accepted_without_a_complete_pipeline(
    api_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "supabase_url", "")
    api_client.app.state.arq_pool = RedisStub()
    payload = {
        "documentId": DOCUMENT_ID,
        "organizationId": ORGANIZATION_ID,
        "storageKey": f"orgs/{ORGANIZATION_ID}/docs/2026/03/{DOCUMENT_ID}",
        "mimeType": "application/pdf",
        "sha256": "a" * 64,
        "kind": "receipt",
    }

    response = post_signed(api_client, "/v1/documents/scan", payload)

    assert response.status_code == 503


@pytest.mark.asyncio
async def test_receipt_extraction_returns_only_unconfirmed_suggestions(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "max_document_bytes", 1024)
    monkeypatch.setattr(
        core_service,
        "_extract_text",
        lambda _content, _mime, _deadline: (
            "PHARMACIE EXEMPLE\nDate: 2026-03-08\nTotal TTC: 12 500 XAF"
        ),
    )
    payload = core_service.ExtractReceiptIn(
        documentId=DOCUMENT_ID,
        mimeType="application/pdf",
        kind="receipt",
        contentBase64=base64.b64encode(b"%PDF-1.7").decode(),
    )
    result = await core_service.extract_receipt(payload)
    assert result.document_id == DOCUMENT_ID
    assert result.amount == "12500"
    assert result.currency == "XAF"
    assert result.date is not None
    assert result.date.isoformat() == "2026-03-08"
    assert result.lines == []
    assert result.confidence is None
    assert result.warnings


def test_timestamp_returns_service_unavailable_without_a_tsa(
    api_client: TestClient,
) -> None:
    api_client.app.state.arq_pool = RedisStub()
    payload = {
        "documentId": DOCUMENT_ID,
        "sha256": "a" * 64,
        "hashAlgorithm": "sha256",
    }
    response = post_signed(api_client, "/v1/documents/timestamp", payload)
    assert response.status_code == 503


def test_timestamp_idempotency_replays_the_same_proof(
    api_client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls = 0

    async def issue_timestamp(_sha256: str):
        nonlocal calls
        calls += 1
        return (
            "Test TSA",
            base64.b64encode(b"tsa-token").decode(),
            datetime(2026, 3, 8, tzinfo=UTC),
        )

    monkeypatch.setattr(main_router, "request_timestamp", issue_timestamp)
    api_client.app.state.arq_pool = RedisStub()
    payload = {
        "documentId": DOCUMENT_ID,
        "sha256": "a" * 64,
        "hashAlgorithm": "sha256",
    }

    first = post_signed(api_client, "/v1/documents/timestamp", payload)
    second = post_signed(api_client, "/v1/documents/timestamp", payload)

    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert calls == 1


def test_parse_statement_csv_returns_normalized_proposals(
    api_client: TestClient,
) -> None:
    content = (
        "Date;Libellé;Débit;Crédit\n"
        "12/01/2025;PHARMACIE;25 000,00;\n"
        "15/01/2025;CLIENT; ;15000\n"
    ).encode()
    payload = {
        "contentBase64": base64.b64encode(content).decode(),
        "filename": "releve.csv",
        "mimeType": "text/csv",
        "currency": "XAF",
    }

    response = post_signed(api_client, "/v1/parse-statement", payload)

    assert response.status_code == 200
    result = response.json()
    assert result["detectedFormat"] == "csv"
    assert result["currency"] == "XAF"
    assert [row["amount"] for row in result["proposals"]] == ["25000.00", "15000"]
    assert [row["direction"] for row in result["proposals"]] == ["out", "in"]
    assert all(row["fingerprint"].startswith("sha256:") for row in result["proposals"])
    assert any("vérifiées" in warning for warning in result["warnings"])


def test_parse_statement_requires_signature(api_client: TestClient) -> None:
    response = api_client.post("/v1/parse-statement", json={})
    assert response.status_code == 401


def test_parse_statement_xlsx_reads_first_visible_sheet() -> None:
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(["Date", "Description", "Amount", "Direction"])
    sheet.append(["2025-01-12", "PHARMACIE", 25000, "out"])
    buffer = BytesIO()
    workbook.save(buffer)
    workbook.close()
    payload = ParseStatementIn(
        contentBase64=base64.b64encode(buffer.getvalue()).decode(),
        filename="releve.xlsx",
        mimeType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        currency="XAF",
    )

    result = parse_statement(payload)

    assert result.detected_format == "xlsx"
    assert len(result.proposals) == 1
    assert result.proposals[0].amount == "25000"
    assert result.proposals[0].direction == "out"


def test_parse_statement_pdf_table_returns_normalized_proposal() -> None:
    buffer = BytesIO()
    canvas = Canvas(buffer, pagesize=(400, 200))
    columns = [20, 120, 280, 340, 390]
    rows = [175, 145, 115]
    for x in columns:
        canvas.line(x, rows[-1], x, rows[0])
    for y in rows:
        canvas.line(columns[0], y, columns[-1], y)
    for x, value in zip(columns[:-1], ["Date", "Description", "Amount", "Direction"]):
        canvas.drawString(x + 3, 153, value)
    for x, value in zip(
        columns[:-1],
        ["2025-01-12", "PHARMACIE", "25000", "out"],
    ):
        canvas.drawString(x + 3, 123, value)
    canvas.save()
    payload = ParseStatementIn(
        contentBase64=base64.b64encode(buffer.getvalue()).decode(),
        filename="releve.pdf",
        mimeType="application/pdf",
        currency="XAF",
    )

    result = parse_statement(payload)

    assert result.detected_format == "pdf"
    assert len(result.proposals) == 1
    assert result.proposals[0].date.isoformat() == "2025-01-12"
    assert result.proposals[0].label == "PHARMACIE"
    assert result.proposals[0].amount == "25000"
    assert result.proposals[0].direction == "out"


def test_parse_statement_rejects_malformed_pdf(api_client: TestClient) -> None:
    payload = {
        "contentBase64": base64.b64encode(b"%PDF-1.7\nbroken").decode(),
        "filename": "releve.pdf",
        "mimeType": "application/pdf",
        "currency": "XAF",
    }

    response = post_signed(api_client, "/v1/parse-statement", payload)

    assert response.status_code == 422
