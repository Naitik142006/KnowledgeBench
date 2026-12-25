import time
from typing import Dict, Optional
from fastapi import HTTPException, status
from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("core.rate_limit")

# In-memory sliding window fallback: client_id -> list of timestamps
_RATE_LIMIT_BUCKET: Dict[str, list[float]] = {}
WINDOW_SECONDS = 60
MAX_REQUESTS_PER_WINDOW = 60

_redis_client = None
_redis_init_attempted = False


def _get_redis_client():
    """Lazily connects to Redis when running in multi-worker / production environments."""
    global _redis_client, _redis_init_attempted
    if _redis_init_attempted:
        return _redis_client
    _redis_init_attempted = True
    if not (settings.environment.lower() == "production" or settings.use_celery_worker):
        return None
    try:
        import redis
        client = redis.Redis.from_url(
            settings.redis_url,
            socket_connect_timeout=1.5,
            socket_timeout=1.5,
            decode_responses=True,
        )
        client.ping()
        _redis_client = client
        logger.info("rate_limit_redis_enabled")
    except Exception as e:
        logger.warning("rate_limit_redis_unavailable_fallback_in_memory", error=str(e))
        _redis_client = None
    return _redis_client


def _check_redis_rate_limit(client, client_id: str, limit: int, now: float) -> Optional[bool]:
    key = f"kb:rl:{client_id}"
    window_start = now - WINDOW_SECONDS
    member = f"{now:.6f}"
    try:
        pipe = client.pipeline(transaction=True)
        pipe.zremrangebyscore(key, 0, window_start)
        pipe.zcard(key)
        pipe.zadd(key, {member: now})
        pipe.expire(key, WINDOW_SECONDS + 5)
        results = pipe.execute()
        current_count = int(results[1])
        if current_count >= limit:
            client.zrem(key, member)
            return False
        return True
    except Exception as e:
        logger.warning("rate_limit_redis_error_fallback", error=str(e))
        return None


def check_rate_limit(client_id: str, max_requests: int | None = None) -> bool:
    limit = max_requests if max_requests is not None else settings.rate_limit_per_minute
    now = time.time()

    rclient = _get_redis_client()
    if rclient is not None:
        redis_result = _check_redis_rate_limit(rclient, client_id, limit, now)
        if redis_result is not None:
            return redis_result

    # In-memory sliding window fallback (single-process dev / Redis unavailable)
    bucket = _RATE_LIMIT_BUCKET.get(client_id, [])
    bucket = [t for t in bucket if now - t < WINDOW_SECONDS]

    if len(bucket) >= limit:
        _RATE_LIMIT_BUCKET[client_id] = bucket
        return False

    bucket.append(now)
    _RATE_LIMIT_BUCKET[client_id] = bucket
    return True


def enforce_cost_budget(estimated_tokens: int, estimated_cost_usd: float):
    """Guards against runaway API spend or denial-of-wallet attacks."""
    if estimated_tokens > settings.max_tokens_per_run:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Token budget exceeded: {estimated_tokens} tokens requested (max {settings.max_tokens_per_run}).",
        )

    if estimated_cost_usd > settings.max_cost_usd_per_run:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cost budget exceeded: Estimated ${estimated_cost_usd:.3f} exceeds maximum allowed budget ${settings.max_cost_usd_per_run:.2f}.",
        )
