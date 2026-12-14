"""Tests de contrôle tenant avant tout accès au bucket privé."""

import pytest
from app.core.config import settings
from app.services.supabase_storage import download_document


@pytest.mark.asyncio
async def test_storage_rejects_a_key_from_another_organization(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "supabase_url", "https://supabase.example.test")
    monkeypatch.setattr(settings, "supabase_service_role_key", "test-service-role-key")
    organization_id = "123e4567-e89b-42d3-a456-426614174000"

    with pytest.raises(ValueError, match="n'appartient pas"):
        await download_document(
            organization_id,
            "orgs/123e4567-e89b-42d3-a456-426614174001/docs/2026/03/file",
        )
