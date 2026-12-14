"""Cache Redis des résultats d'opérations internes identifiées."""

import hashlib
import inspect
import json
import logging
import secrets
from collections.abc import Awaitable, Callable

from arq.connections import ArqRedis
from fastapi import HTTPException, Request, status
from pydantic import BaseModel
from redis.exceptions import RedisError

logger = logging.getLogger(__name__)
_RELEASE_LOCK_SCRIPT = """
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
"""


async def execute_idempotently[ResponseModel: BaseModel](
    request: Request,
    operation: str,
    response_model: type[ResponseModel],
    action: Callable[[], Awaitable[ResponseModel]],
) -> ResponseModel:
    """Rejoue le résultat pour une même clé et un corps identique."""
    pool: ArqRedis | None = getattr(request.app.state, "arq_pool", None)
    if pool is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le stockage d'idempotence Redis n'est pas disponible.",
        )

    raw_body = await request.body()
    request_hash = hashlib.sha256(raw_body).hexdigest()
    idempotency_key = request.headers.get("idempotency-key", "")
    key_hash = hashlib.sha256(idempotency_key.encode()).hexdigest()
    cache_key = f"document-intelligence:idempotency:{operation}:{key_hash}"
    lock_key = f"{cache_key}:lock"
    lock_value = secrets.token_hex(16)

    try:
        cached = await pool.get(cache_key)
        if cached is not None:
            return _decode_cached_result(cached, request_hash, response_model)

        acquired = await pool.set(lock_key, lock_value, nx=True, ex=60)
    except RedisError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le stockage d'idempotence Redis est temporairement indisponible.",
        ) from error
    if not acquired:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Une opération avec cette clé d'idempotence est déjà en cours.",
        )

    try:
        result = await action()
        cached_value = json.dumps(
            {
                "requestHash": request_hash,
                "response": result.model_dump(mode="json", by_alias=True),
            },
            separators=(",", ":"),
        )
        await pool.set(cache_key, cached_value, ex=86_400)
        return result
    except RedisError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le stockage d'idempotence Redis est temporairement indisponible.",
        ) from error
    finally:
        try:
            release = pool.eval(_RELEASE_LOCK_SCRIPT, 1, lock_key, lock_value)
            if inspect.isawaitable(release):
                await release
        except RedisError as error:
            logger.warning(
                "Expiration TTL libérera un verrou d'idempotence (cause=%s).",
                type(error).__name__,
            )


def _decode_cached_result[ResponseModel: BaseModel](
    cached: bytes | str,
    request_hash: str,
    response_model: type[ResponseModel],
) -> ResponseModel:
    """Valide le corps lié à la clé avant de rejouer le résultat."""
    try:
        value = json.loads(cached)
    except (TypeError, json.JSONDecodeError) as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le résultat idempotent stocké est invalide.",
        ) from error
    if not isinstance(value, dict) or "response" not in value:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Le résultat idempotent stocké est invalide.",
        )
    if value.get("requestHash") != request_hash:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="La clé d'idempotence a déjà été utilisée avec un autre corps.",
        )
    return response_model.model_validate(value["response"])
