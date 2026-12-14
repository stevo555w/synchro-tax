"""Entrée FastAPI et lifecycle de la file de travaux Redis/ARQ."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from arq import create_pool
from arq.connections import RedisSettings
from fastapi import FastAPI

from app.api.routers.health import router as health_router
from app.api.routers.main_router import router as service_router
from app.core.config import settings


@asynccontextmanager
async def lifespan(application: FastAPI) -> AsyncIterator[None]:
    """Valide HMAC au démarrage et ouvre la connexion de queue si configurée."""
    if len(settings.service_hmac_secret) < 32:
        raise RuntimeError("SERVICE_HMAC_SECRET doit contenir au moins 32 caractères.")

    arq_pool = None
    if settings.redis_url:
        arq_pool = await create_pool(RedisSettings.from_dsn(settings.redis_url))
    application.state.arq_pool = arq_pool
    try:
        yield
    finally:
        if arq_pool is not None:
            await arq_pool.aclose()


app = FastAPI(
    title="GUC Document Intelligence",
    version="1.0.0",
    description=(
        "Service interne HMAC pour OCR, scan antivirus asynchrone et "
        "horodatage RFC 3161."
    ),
    lifespan=lifespan,
)
app.include_router(health_router, tags=["health"])
app.include_router(service_router, tags=["document-intelligence"])


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8002)
