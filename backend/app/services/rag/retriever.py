import uuid
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.models.research import Chunk, Source

async def semantic_search(
    query_embedding: list[float],
    research_request_id: uuid.UUID,
    db: AsyncSession,
    top_k: int = 10,
) -> list[Chunk]:
    stmt = (
        select(Chunk)
        .where(Chunk.research_request_id == research_request_id)
        .where(Chunk.embedding.isnot(None))
        .order_by(Chunk.embedding.cosine_distance(query_embedding))
        .limit(top_k)
    )
    result = await db.execute(stmt)
    return list(result.scalars().all())

async def keyword_search(
    query: str,
    research_request_id: uuid.UUID,
    db: AsyncSession,
    top_k: int = 10,
) -> list[Chunk]:
    # PostgreSQL full-text search with plainto_tsquery
    raw_sql = text("""
        SELECT id FROM chunks
        WHERE research_request_id = :req_id
          AND to_tsvector('english', text) @@ plainto_tsquery('english', :query)
        ORDER BY ts_rank(to_tsvector('english', text), plainto_tsquery('english', :query)) DESC
        LIMIT :limit
    """)
    res = await db.execute(raw_sql, {
        "req_id": research_request_id,
        "query": query,
        "limit": top_k
    })
    chunk_ids = [row[0] for row in res.fetchall()]
    if not chunk_ids:
        # Fallback to simple ILIKE search if dictionary matches are sparse
        words = [w.strip() for w in query.split() if len(w.strip()) > 3][:3]
        if words:
            conditions = " OR ".join([f"text ILIKE :w_{i}" for i in range(len(words))])
            params = {f"w_{i}": f"%{w}%" for i, w in enumerate(words)}
            params["req_id"] = research_request_id
            params["limit"] = top_k
            fallback_sql = text(f"SELECT id FROM chunks WHERE research_request_id = :req_id AND ({conditions}) LIMIT :limit")
            res_fb = await db.execute(fallback_sql, params)
            chunk_ids = [row[0] for row in res_fb.fetchall()]

    if not chunk_ids:
        return []

    stmt = select(Chunk).where(Chunk.id.in_(chunk_ids))
    result = await db.execute(stmt)
    chunks_map = {c.id: c for c in result.scalars().all()}
    return [chunks_map[cid] for cid in chunk_ids if cid in chunks_map]

async def hybrid_search(
    query: str,
    query_embedding: list[float],
    research_request_id: uuid.UUID,
    db: AsyncSession,
    top_k: int = 12,
    alpha: float = 0.6,
) -> list[Chunk]:
    sem_chunks = await semantic_search(query_embedding, research_request_id, db, top_k=top_k * 2)
    kw_chunks = await keyword_search(query, research_request_id, db, top_k=top_k * 2)

    # Reciprocal Rank Fusion (RRF)
    scores: dict[uuid.UUID, float] = {}
    chunk_store: dict[uuid.UUID, Chunk] = {}

    for rank, chunk in enumerate(sem_chunks):
        chunk_store[chunk.id] = chunk
        scores[chunk.id] = scores.get(chunk.id, 0.0) + (alpha * (1.0 / (rank + 60)))

    for rank, chunk in enumerate(kw_chunks):
        chunk_store[chunk.id] = chunk
        scores[chunk.id] = scores.get(chunk.id, 0.0) + ((1.0 - alpha) * (1.0 / (rank + 60)))

    # Sort descending by RRF score
    sorted_ids = sorted(scores.keys(), key=lambda cid: scores[cid], reverse=True)
    return [chunk_store[cid] for cid in sorted_ids[:top_k]]
