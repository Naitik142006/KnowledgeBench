import asyncio
from functools import lru_cache
from typing import Sequence
from app.core.logging import logger

_EMBED_MODEL = None

def get_embed_model():
    global _EMBED_MODEL
    if _EMBED_MODEL is None:
        try:
            from fastembed import TextEmbedding
            _EMBED_MODEL = TextEmbedding(model_name="BAAI/bge-small-en-v1.5")
            logger.info("fastembed_model_initialized", model="BAAI/bge-small-en-v1.5")
        except Exception as e:
            logger.error("fastembed_init_failed", error=str(e))
            raise e
    return _EMBED_MODEL

async def embed_texts(texts: Sequence[str]) -> list[list[float]]:
    if not texts:
        return []

    model = get_embed_model()
    # Run CPU intensive embedding in default threadpool to keep async event loop non-blocking
    loop = asyncio.get_running_loop()

    def _sync_embed():
        raw_embs = list(model.embed(list(texts)))
        return [e.tolist() for e in raw_embs]

    vectors = await loop.run_in_executor(None, _sync_embed)
    return vectors

async def embed_query(query: str) -> list[float]:
    vectors = await embed_texts([query])
    if vectors:
        return vectors[0]
    return [0.0] * 384
