"""Tests du protocole ClamAV INSTREAM sans daemon externe."""

import asyncio

import pytest
from app.core.config import settings
from app.services.antivirus import scan_bytes


@pytest.mark.parametrize(
    ("reply", "expected"),
    [(b"stream: OK\0", "clean"), (b"stream: Eicar FOUND\0", "infected")],
)
@pytest.mark.asyncio
async def test_clamav_stream_verdict(
    monkeypatch: pytest.MonkeyPatch,
    reply: bytes,
    expected: str,
) -> None:
    received = bytearray()

    async def handle_client(
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
    ) -> None:
        assert await reader.readexactly(len(b"zINSTREAM\0")) == b"zINSTREAM\0"
        while True:
            length = int.from_bytes(await reader.readexactly(4), "big")
            if length == 0:
                break
            received.extend(await reader.readexactly(length))
        writer.write(reply)
        await writer.drain()
        writer.close()
        await writer.wait_closed()

    server = await asyncio.start_server(handle_client, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    monkeypatch.setattr(settings, "clamav_host", "127.0.0.1")
    monkeypatch.setattr(settings, "clamav_port", port)
    try:
        assert await scan_bytes(b"document bytes") == expected
        assert received == b"document bytes"
    finally:
        server.close()
        await server.wait_closed()
