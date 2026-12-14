"""FastAPI application lifecycle and bounded HTTP request handling."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api.routers.health import router as health_router
from app.api.routers.main_router import router as service_router
from app.core.config import settings

MAX_REQUEST_BODY_BYTES = 2 * 1024 * 1024


@asynccontextmanager
async def lifespan(_application: FastAPI):
    """Fail closed at startup when inter-service authentication is not configured."""
    if len(settings.service_hmac_secret) < 32:
        raise RuntimeError("SERVICE_HMAC_SECRET doit contenir au moins 32 caractères.")
    yield


class RequestBodyLimitMiddleware:
    """Buffer bounded JSON requests before FastAPI parses their bodies."""

    def __init__(
        self,
        app: ASGIApp,
        max_bytes: int = MAX_REQUEST_BODY_BYTES,
    ) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] not in {"POST", "PUT", "PATCH"}:
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers", []))
        content_length = headers.get(b"content-length")
        if content_length is not None:
            try:
                if int(content_length) > self.max_bytes:
                    await self._reject(send)
                    return
            except ValueError:
                await self._reject(send)
                return

        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            body.extend(message.get("body", b""))
            if len(body) > self.max_bytes:
                await self._reject(send)
                return
            if not message.get("more_body", False):
                break

        replayed = False

        async def replay_body() -> Message:
            nonlocal replayed
            if replayed:
                return {"type": "http.request", "body": b"", "more_body": False}
            replayed = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        await self.app(scope, replay_body, send)

    @staticmethod
    async def _reject(send: Send) -> None:
        content = b'{"detail":"Request body too large."}'
        await send(
            {
                "type": "http.response.start",
                "status": 413,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"content-length", str(len(content)).encode("ascii")),
                ],
            }
        )
        await send({"type": "http.response.body", "body": content})


app = FastAPI(
    title="GUC Reconciliation",
    version="1.0.0",
    description="Stateless HMAC-authenticated matching suggestions; no database access.",
    lifespan=lifespan,
)
app.add_middleware(RequestBodyLimitMiddleware)
app.include_router(health_router, tags=["health"])
app.include_router(service_router, tags=["reconciliation"])


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8003)
