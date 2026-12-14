"""Client minimal du protocole INSTREAM de ClamAV (`clamd`)."""

import asyncio
import struct

from app.core.config import settings

CHUNK_SIZE = 64 * 1024


async def scan_bytes(content: bytes) -> str:
    """Retourne `clean` ou `infected`; toute réponse non reconnue échoue fermé."""
    if not settings.clamav_host:
        raise RuntimeError("Le serveur ClamAV n'est pas configuré.")

    reader, writer = await asyncio.wait_for(
        asyncio.open_connection(settings.clamav_host, settings.clamav_port),
        timeout=settings.clamav_timeout_seconds,
    )
    try:
        writer.write(b"zINSTREAM\0")
        for offset in range(0, len(content), CHUNK_SIZE):
            chunk = content[offset : offset + CHUNK_SIZE]
            writer.write(struct.pack("!I", len(chunk)))
            writer.write(chunk)
            await writer.drain()
        writer.write(struct.pack("!I", 0))
        await writer.drain()
        response = await asyncio.wait_for(
            reader.readuntil(b"\0"),
            timeout=settings.clamav_timeout_seconds,
        )
    finally:
        writer.close()
        await writer.wait_closed()

    result = response.decode("utf-8", errors="replace").strip("\0")
    if result.endswith(" OK"):
        return "clean"
    if result.endswith(" FOUND"):
        return "infected"
    raise RuntimeError("ClamAV a retourné une réponse inconnue.")
