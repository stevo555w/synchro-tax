"""Contract and scoring tests; no database or network calls are made."""

import json
import time
from typing import Any

import pytest
from app.core.config import settings
from app.core.security import create_signature, reject_replay
from app.main import app
from fastapi import HTTPException
from fastapi.testclient import TestClient

SECRET = "reconciliation-test-secret-with-at-least-32-characters"
TRANSACTION_ID = "00000000-0000-4000-8000-000000000001"
ENTRY_ID_1 = "00000000-0000-4000-8000-000000000011"
ENTRY_ID_2 = "00000000-0000-4000-8000-000000000012"
PARTY_ID_1 = "00000000-0000-4000-8000-000000000021"
PARTY_ID_2 = "00000000-0000-4000-8000-000000000022"


@pytest.fixture
def api_client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(settings, "service_hmac_secret", SECRET)
    with TestClient(app) as client:
        yield client


def signed_headers(path: str, body: bytes, **extra: str) -> dict[str, str]:
    timestamp = str(int(time.time()))
    return {
        "content-type": "application/json",
        "x-service-timestamp": timestamp,
        "x-signature": create_signature(SECRET, timestamp, path, body),
        "idempotency-key": "reconciliation-test-01",
        **extra,
    }


def post_signed(client: TestClient, path: str, payload: dict[str, Any]) -> Any:
    body = json.dumps(payload, separators=(",", ":")).encode()
    return client.post(path, content=body, headers=signed_headers(path, body))


def transaction(**overrides: Any) -> dict[str, Any]:
    result: dict[str, Any] = {
        "id": TRANSACTION_ID,
        "financialAccountId": "00000000-0000-4000-8000-000000000031",
        "occurredOn": "2026-03-08",
        "amount": "-12500.00",
        "currency": "XAF",
        "description": "PHARMACIE DU CENTRE",
        "matchStatus": "unmatched",
    }
    result.update(overrides)
    return result


def entry(
    entry_id: str = ENTRY_ID_1,
    **overrides: Any,
) -> dict[str, Any]:
    result: dict[str, Any] = {
        "id": entry_id,
        "entryNumber": f"REC-{entry_id[-2:]}",
        "entryDate": "2026-03-08",
        "amount": "12500.00",
        "currency": "XAF",
        "kind": "expense",
        "description": "Pharmacie du Centre",
        "partyId": PARTY_ID_1,
        "status": "validated",
    }
    result.update(overrides)
    return result


def test_health_is_public(api_client: TestClient) -> None:
    response = api_client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_startup_requires_a_32_character_secret(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "service_hmac_secret", "short")
    with pytest.raises(RuntimeError, match="SERVICE_HMAC_SECRET"), TestClient(app):
        pass


def test_signature_is_required(api_client: TestClient) -> None:
    response = api_client.post("/v1/match", json={})
    assert response.status_code == 401


def test_signature_covers_exact_raw_body(api_client: TestClient) -> None:
    path = "/v1/match"
    payload = {"transaction": transaction(), "candidates": []}
    body = json.dumps(payload, separators=(",", ":")).encode()
    response = api_client.post(
        path,
        content=json.dumps(payload, indent=2).encode(),
        headers=signed_headers(path, body),
    )
    assert response.status_code == 401


def test_idempotency_key_length_is_enforced(api_client: TestClient) -> None:
    path = "/v1/match"
    body = b'{"transaction":{},"candidates":[]}'
    response = api_client.post(
        path,
        content=body,
        headers=signed_headers(path, body, **{"idempotency-key": "short"}),
    )
    assert response.status_code == 400


def test_replay_window_accepts_boundary_and_rejects_stale_or_non_ascii() -> None:
    reject_replay("1700000000", now=1700000300)
    with pytest.raises(HTTPException) as stale:
        reject_replay("1700000000", now=1700000301)
    assert stale.value.status_code == 401
    with pytest.raises(HTTPException) as non_ascii:
        reject_replay("١٧٠٠٠٠٠٠٠٠", now=1700000000)
    assert non_ascii.value.status_code == 401


def test_match_scores_exact_and_near_candidates_with_reasons(
    api_client: TestClient,
) -> None:
    payload = {
        "transaction": transaction(),
        "candidates": [
            entry(ENTRY_ID_2, amount="12500.01", description="PHARMACIE CENTRE"),
            entry(),
        ],
    }

    response = post_signed(api_client, "/v1/match", payload)

    assert response.status_code == 200
    results = response.json()["candidates"]
    assert [item["id"] for item in results] == [ENTRY_ID_1, ENTRY_ID_2]
    assert results[0]["score"] == 100
    assert results[0]["eligible"] is True
    assert results[0]["scoreBreakdown"] == {
        "amount": 40,
        "date": 25,
        "label": 25,
        "direction": 10,
    }
    assert any("Amounts match exactly" in reason for reason in results[0]["reasons"])
    assert results[1]["score"] < 100
    assert results[1]["eligible"] is False
    assert any("not equal" in reason for reason in results[1]["reasons"])


@pytest.mark.parametrize(
    ("signed_amount", "entry_kind"),
    [("12500.00", "income"), ("-12500.00", "expense")],
)
def test_match_direction_follows_transaction_sign(
    api_client: TestClient,
    signed_amount: str,
    entry_kind: str,
) -> None:
    payload = {
        "transaction": transaction(amount=signed_amount),
        "candidates": [entry(kind=entry_kind)],
    }

    response = post_signed(api_client, "/v1/match", payload)

    assert response.status_code == 200
    candidate = response.json()["candidates"][0]
    assert candidate["eligible"] is True
    assert candidate["scoreBreakdown"]["direction"] == 10
    assert f"Direction matches ({entry_kind})." in candidate["reasons"]


def test_already_matched_transaction_is_never_recommended(
    api_client: TestClient,
) -> None:
    response = post_signed(
        api_client,
        "/v1/match",
        {
            "transaction": transaction(matchStatus="matched"),
            "candidates": [entry()],
        },
    )

    assert response.status_code == 200
    candidate = response.json()["candidates"][0]
    assert candidate["score"] == 100
    assert candidate["eligible"] is False
    assert "Transaction is already matched." in candidate["reasons"]


def test_corrected_entries_and_ignored_transactions_are_never_recommended(
    api_client: TestClient,
) -> None:
    corrected = post_signed(
        api_client,
        "/v1/match",
        {
            "transaction": transaction(),
            "candidates": [entry(status="corrected")],
        },
    )
    assert corrected.status_code == 200
    corrected_candidate = corrected.json()["candidates"][0]
    assert corrected_candidate["eligible"] is False
    assert any(
        "status is corrected" in reason for reason in corrected_candidate["reasons"]
    )

    ignored = post_signed(
        api_client,
        "/v1/match",
        {
            "transaction": transaction(matchStatus="ignored"),
            "candidates": [entry()],
        },
    )
    assert ignored.status_code == 200
    ignored_candidate = ignored.json()["candidates"][0]
    assert ignored_candidate["eligible"] is False
    assert (
        "Transaction is ignored; only unmatched transactions can be recommended."
        in (ignored_candidate["reasons"])
    )


def test_match_explains_direction_currency_date_and_amount_mismatches(
    api_client: TestClient,
) -> None:
    payload = {
        "transaction": transaction(),
        "candidates": [
            entry(ENTRY_ID_1, kind="income"),
            entry(ENTRY_ID_2, currency="USD"),
            entry(
                "00000000-0000-4000-8000-000000000013",
                entryDate="2026-03-20",
                amount="13000.00",
            ),
        ],
    }

    response = post_signed(api_client, "/v1/match", payload)

    assert response.status_code == 200
    results = {item["id"]: item for item in response.json()["candidates"]}
    assert results[ENTRY_ID_1]["score"] == 0
    assert any(
        "Direction mismatch" in reason for reason in results[ENTRY_ID_1]["reasons"]
    )
    assert results[ENTRY_ID_2]["score"] == 0
    assert any(
        "Currency mismatch" in reason for reason in results[ENTRY_ID_2]["reasons"]
    )
    distant = results["00000000-0000-4000-8000-000000000013"]
    assert distant["eligible"] is False
    assert any("12 days apart" in reason for reason in distant["reasons"])


def test_match_results_are_deterministic_for_equal_scores(
    api_client: TestClient,
) -> None:
    first = entry(ENTRY_ID_1, description="Same label")
    second = entry(ENTRY_ID_2, description="Same label")
    ids_by_input = []
    for candidates in ([first, second], [second, first]):
        response = post_signed(
            api_client,
            "/v1/match",
            {
                "transaction": transaction(description="Same label"),
                "candidates": candidates,
            },
        )
        assert response.status_code == 200
        ids_by_input.append([item["id"] for item in response.json()["candidates"]])
    assert ids_by_input == [[ENTRY_ID_1, ENTRY_ID_2]] * 2


def test_duplicates_group_exact_entries_and_explain_party_and_direction(
    api_client: TestClient,
) -> None:
    payload = {
        "entries": [
            entry(ENTRY_ID_2, entryDate="2026-03-09", description="PHARMACIE CENTRE"),
            entry(),
            entry(
                "00000000-0000-4000-8000-000000000013",
                partyId=PARTY_ID_2,
            ),
        ]
    }

    response = post_signed(api_client, "/v1/duplicates", payload)

    assert response.status_code == 200
    result = response.json()
    assert result["totalGroups"] == 1
    assert result["totalEntries"] == 2
    group = result["groups"][0]
    assert group["score"] >= 75
    assert sum(group["scoreBreakdown"].values()) == group["score"]
    assert group["partyId"] == PARTY_ID_1
    assert {item["id"] for item in group["entries"]} == {ENTRY_ID_1, ENTRY_ID_2}
    assert any("Party matches" in reason for reason in group["reasons"])
    assert any("Direction matches (expense)" in reason for reason in group["reasons"])


def test_duplicate_amount_tolerance_and_party_mismatch(
    api_client: TestClient,
) -> None:
    near_amount = entry(ENTRY_ID_2, amount="12500.01")
    accepted = post_signed(
        api_client,
        "/v1/duplicates",
        {"entries": [entry(), near_amount]},
    )
    assert accepted.status_code == 200
    assert accepted.json()["totalGroups"] == 1
    assert (
        "Amounts differ by no more than 0.01."
        in accepted.json()["groups"][0]["reasons"]
    )

    mismatched_party = post_signed(
        api_client,
        "/v1/duplicates",
        {"entries": [entry(), entry(ENTRY_ID_2, partyId=PARTY_ID_2)]},
    )
    assert mismatched_party.status_code == 200
    assert mismatched_party.json()["groups"] == []


def test_duplicate_direction_and_date_tolerances(api_client: TestClient) -> None:
    wrong_direction = post_signed(
        api_client,
        "/v1/duplicates",
        {"entries": [entry(), entry(ENTRY_ID_2, kind="income")]},
    )
    assert wrong_direction.status_code == 200
    assert wrong_direction.json()["groups"] == []

    outside_window = post_signed(
        api_client,
        "/v1/duplicates",
        {
            "entries": [
                entry(),
                entry(ENTRY_ID_2, entryDate="2026-03-10"),
            ]
        },
    )
    assert outside_window.status_code == 200
    assert outside_window.json()["groups"] == []


def test_input_limits_reject_oversized_candidate_and_pair_work(
    api_client: TestClient,
) -> None:
    too_many_candidates = {
        "transaction": transaction(),
        "candidates": [
            entry(f"00000000-0000-4000-8000-{index:012d}") for index in range(1, 502)
        ],
    }
    response = post_signed(api_client, "/v1/match", too_many_candidates)
    assert response.status_code == 422

    too_many_pairs = {
        "entries": [
            entry(f"00000000-0000-4000-8000-{index:012d}") for index in range(1, 318)
        ]
    }
    response = post_signed(api_client, "/v1/duplicates", too_many_pairs)
    assert response.status_code == 422


def test_invalid_amount_and_unknown_fields_are_rejected(
    api_client: TestClient,
) -> None:
    bad_amount = post_signed(
        api_client,
        "/v1/match",
        {"transaction": transaction(amount="NaN"), "candidates": []},
    )
    assert bad_amount.status_code == 422

    unknown_field = post_signed(
        api_client,
        "/v1/match",
        {"transaction": transaction(secret="unexpected"), "candidates": []},
    )
    assert unknown_field.status_code == 422


def test_request_body_size_is_bounded(api_client: TestClient) -> None:
    path = "/v1/match"
    body = b"x" * (2 * 1024 * 1024 + 1)
    response = api_client.post(path, content=body)
    assert response.status_code == 413
