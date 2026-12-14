"""Tests de fenêtre anti-rejeu et matière signée."""

import pytest
from app.core.security import create_signature, reject_replay
from fastapi import HTTPException


def test_signature_includes_timestamp_path_and_raw_body() -> None:
    signature = create_signature(
        "a sufficiently long service secret",
        "1772995200",
        "/v1/documents/scan",
        b'{"documentId":"doc"}',
    )
    assert signature.startswith("sha256=")
    assert signature != create_signature(
        "a sufficiently long service secret",
        "1772995200",
        "/v1/documents/scan",
        b'{ "documentId": "doc" }',
    )


@pytest.mark.parametrize("timestamp", ["not-a-timestamp", "0000000000", "9999999999"])
def test_replay_guard_rejects_invalid_or_outdated_timestamps(
    timestamp: str,
) -> None:
    with pytest.raises(HTTPException) as error:
        reject_replay(timestamp, now=1_772_995_200)
    assert error.value.status_code == 401
