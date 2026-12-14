"""Authenticated reconciliation endpoints."""

from fastapi import APIRouter, Depends

from app.core.security import verify_signature
from app.schemas.models import DuplicatesIn, DuplicatesOut, MatchIn, MatchOut
from app.services.core_service import Service

router = APIRouter(dependencies=[Depends(verify_signature)])
service = Service()


@router.post("/v1/match", response_model=MatchOut)
def v1_match(payload: MatchIn) -> MatchOut:
    """Rank accounting-entry candidates for one unmatched bank transaction."""
    return service.match(payload)


@router.post("/v1/duplicates", response_model=DuplicatesOut)
def v1_duplicates(payload: DuplicatesIn) -> DuplicatesOut:
    """Return bounded groups of likely duplicate accounting entries."""
    return service.duplicates(payload)
