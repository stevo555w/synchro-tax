"""Lecture strictement en lecture du bucket privé Supabase Storage."""

from urllib.parse import quote

import httpx

from app.core.config import settings


async def download_document(organization_id: str, storage_key: str) -> bytes:
    """Télécharge un objet appartenant à l'organisation indiquée."""
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise RuntimeError("Supabase Storage n'est pas configuré.")
    if not storage_key.startswith(f"orgs/{organization_id}/docs/"):
        raise ValueError("La clé Storage n'appartient pas à l'organisation.")
    if any(segment in {".", ".."} for segment in storage_key.split("/")):
        raise ValueError("La clé Storage contient un segment interdit.")

    url = (
        f"{settings.supabase_url.rstrip('/')}/storage/v1/object/"
        f"{quote(settings.documents_storage_bucket, safe='')}/"
        f"{quote(storage_key, safe='/')}"
    )
    headers = {
        "apikey": settings.supabase_service_role_key,
        "Authorization": f"Bearer {settings.supabase_service_role_key}",
    }
    async with httpx.AsyncClient(timeout=20) as client:
        async with client.stream("GET", url, headers=headers) as response:
            response.raise_for_status()
            content_length = response.headers.get("content-length")
            if content_length and int(content_length) > settings.max_document_bytes:
                raise ValueError("L'objet Storage dépasse la taille maximale.")
            content = bytearray()
            async for chunk in response.aiter_bytes(64 * 1024):
                content.extend(chunk)
                if len(content) > settings.max_document_bytes:
                    raise ValueError("L'objet Storage dépasse la taille maximale.")
        if not content:
            raise ValueError("L'objet Storage est vide.")
        return bytes(content)
