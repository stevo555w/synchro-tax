"""FastAPI application lifecycle and route registration."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.api.routers.health import router as health_router
from app.api.routers.main_router import router as service_router
from app.core.config import settings

MAX_REQUEST_BODY_BYTES = 512 * 1024


@asynccontextmanager
async def lifespan(_application: FastAPI) -> AsyncIterator[None]:
    """Fail closed when service-to-service authentication is not configured."""
    if len(settings.service_hmac_secret.encode("utf-8")) < 32:
        raise RuntimeError("SERVICE_HMAC_SECRET doit contenir au moins 32 octets.")
    yield


class RequestBodyLimitMiddleware:
    """Reject oversized service requests before buffering or parsing JSON."""

    def __init__(self, app: ASGIApp, max_bytes: int = MAX_REQUEST_BODY_BYTES) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope.get("method") != "POST"
            or not scope.get("path", "").startswith("/v1/")
        ):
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
            if message["type"] != "http.request":
                continue
            body.extend(message.get("body", b""))
            if len(body) > self.max_bytes:
                await self._reject(send)
                return
            if not message.get("more_body", False):
                break

        buffered_body = bytes(body)
        replayed = False

        async def replay_receive() -> Message:
            nonlocal replayed
            if not replayed:
                replayed = True
                return {
                    "type": "http.request",
                    "body": buffered_body,
                    "more_body": False,
                }
            return await receive()

        await self.app(scope, replay_receive, send)

    @staticmethod
    async def _reject(send: Send) -> None:
        body = b'{"detail":"Request body exceeds the 524288-byte limit."}'
        await send(
            {
                "type": "http.response.start",
                "status": 413,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"content-length", str(len(body)).encode("ascii")),
                ],
            }
        )
        await send({"type": "http.response.body", "body": body})


app = FastAPI(
    title="GUC Tax Engine",
    version="1.0.0",
    description="Stateless Decimal formula evaluation for internal tax-rule proposals.",
    lifespan=lifespan,
)
app.add_middleware(RequestBodyLimitMiddleware)
app.include_router(health_router, tags=["health"])
app.include_router(service_router, tags=["tax-engine"])


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8001)
