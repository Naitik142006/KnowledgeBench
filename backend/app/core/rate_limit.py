import time
from typing import Dict, Tuple
from fastapi import Request, HTTPException, status
from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger("core.rate_limit")

# In-memory sliding window rate limiter: client_id -> list of timestamps
_RATE_LIMIT_BUCKET: Dict[str, list[float]] = {}
WINDOW_SECONDS = 60
MAX_REQUESTS_PER_WINDOW = 60

def check_rate_limit(client_id: str, max_requests: int | None = None) -> bool:
    limit = max_requests if max_requests is not None else settings.rate_limit_per_minute
    now = time.time()
    if client_id not in _RATE_LIMIT_BUCKET:
        _RATE_LIMIT_BUCKET[client_id] = []

    # Filter out timestamps older than the window
    _RATE_LIMIT_BUCKET[client_id] = [
        t for t in _RATE_LIMIT_BUCKET[client_id] if now - t < WINDOW_SECONDS
    ]

    if len(_RATE_LIMIT_BUCKET[client_id]) >= limit:
        return False

    _RATE_LIMIT_BUCKET[client_id].append(now)
    return True

def enforce_cost_budget(estimated_tokens: int, estimated_cost_usd: float):
    """
    Guards against runaway API spend or denial-of-wallet attacks.
    """
    if estimated_tokens > settings.max_tokens_per_run:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Token budget exceeded: {estimated_tokens} tokens requested (max {settings.max_tokens_per_run})."
        )

    if estimated_cost_usd > settings.max_cost_usd_per_run:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cost budget exceeded: Estimated ${estimated_cost_usd:.3f} exceeds maximum allowed budget ${settings.max_cost_usd_per_run:.2f}."
        )
