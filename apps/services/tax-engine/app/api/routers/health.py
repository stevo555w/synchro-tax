"""
Rôle : Sonde /health.

À respecter :
  - Réponse: {'status': 'ok'}.
"""

from app.core.security import verify_request
from fastapi import APIRouter, Request

router = APIRouter()


@router.get("/health")
async def health(request: Request) -> dict[str, str]:
    await verify_request(request)
    return {"status": "ok"}
