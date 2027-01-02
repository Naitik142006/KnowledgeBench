import json
import math
import re
import uuid
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Sequence
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import logger
from app.db.models.library import DocumentChunk

STOPWORDS = {
    "the", "and", "for", "that", "this", "with", "from", "are", "was", "were",
    "have", "has", "had", "what", "when", "where", "which", "who", "whom", "how",
    "why", "does", "did", "can", "could", "should", "would", "into", "about",
    "over", "under", "between", "their", "there", "these", "those", "your", "our",
}


def cosine_similarity(v1: Sequence[float], v2: Sequence[float]) -> float:
    """Computes cosine similarity between two float vectors (numpy.ndarray-safe)."""
    if v1 is None or v2 is None or len(v1) == 0 or len(v2) == 0 or len(v1) != len(v2):
        return 0.0
    dot = sum(float(a) * float(b) for a, b in zip(v1, v2))
    norm1 = math.sqrt(sum(float(a) * float(a) for a in v1))
    norm2 = math.sqrt(sum(float(b) * float(b) for b in v2))
    if norm1 == 0.0 or norm2 == 0.0:
        return 0.0
    return dot / (norm1 * norm2)


def _tokenize(text_val: str) -> List[str]:
    return [
        w for w in re.findall(r"[a-z0-9]+", (text_val or "").lower())
        if len(w) > 2 and w not in STOPWORDS
    ]


def _parse_embedding(raw: Any) -> List[float]:
    if raw is None:
        return []
    if isinstance(raw, list):
        return raw
    if isinstance(raw, str):
        if not raw.strip():
            return []
        try:
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, list) else []
        except Exception:
            return []
    if hasattr(raw, "tolist"):
        converted = raw.tolist()
        return converted if isinstance(converted, list) else []
    return list(raw) if hasattr(raw, "__iter__") else []


def _keyword_score(query_tokens: List[str], content_lower: str) -> float:
    """Lightweight TF + coverage score for SQLite fallback and reranking."""
    if not query_tokens or not content_lower:
        return 0.0
    content_tokens = _tokenize(content_lower)
    if not content_tokens:
        return 0.0
    tf: Dict[str, int] = {}
    for tok in content_tokens:
        tf[tok] = tf.get(tok, 0) + 1
    unique_q = set(query_tokens)
    hits = sum(1 for qt in unique_q if qt in tf)
    coverage = hits / len(unique_q)
    # Saturated term frequency bonus
    freq_bonus = sum(min(3, tf.get(qt, 0)) / 3.0 for qt in unique_q) / len(unique_q)
    return 0.65 * coverage + 0.35 * freq_bonus


def _jaccard_similarity(text_a: str, text_b: str) -> float:
    ta = set(_tokenize(text_a))
    tb = set(_tokenize(text_b))
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


@dataclass
class RankedChunk:
    chunk: DocumentChunk
    vector_score: float = 0.0
    keyword_score: float = 0.0
    rrf_score: float = 0.0
    final_score: float = 0.0
    via_okf: bool = False


def rrf_fuse(
    vector_ranked: List[uuid.UUID],
    keyword_ranked: List[uuid.UUID],
    k: int = 60,
) -> Dict[uuid.UUID, float]:
    """Reciprocal Rank Fusion merging dense vector and lexical keyword rankings."""
    scores: Dict[uuid.UUID, float] = {}
    for rank, cid in enumerate(vector_ranked, start=1):
        scores[cid] = scores.get(cid, 0.0) + 1.0 / (k + rank)
    for rank, cid in enumerate(keyword_ranked, start=1):
        scores[cid] = scores.get(cid, 0.0) + 1.0 / (k + rank)
    return scores


def rerank_and_deduplicate(
    question: str,
    candidates: List[RankedChunk],
    top_k: int = 8,
    min_vector_score: float = 0.18,
    min_keyword_score: float = 0.25,
    max_chunks_per_doc: Optional[int] = None,
    doc_diversity_penalty: Optional[float] = None,
    diversity_min_score_ratio: Optional[float] = None,
) -> List[RankedChunk]:
    """Reranks fused candidates using semantic similarity, exact phrase/bigram overlap,
    and coverage, removes near-duplicate overlapping chunks, and optionally applies
    relevance-gated per-document diversity balancing.

    When `max_chunks_per_doc` is > 0, Pass 1 greedily selects up to `max_chunks_per_doc`
    chunks per document while applying a soft `doc_diversity_penalty * count_for_doc`
    to competitive candidates (final_score >= diversity_min_score_ratio * best_score).
    Pass 2 backfills remaining slots up to `top_k` in pure score order so no slot is wasted.
    Set `max_chunks_per_doc=0` and `doc_diversity_penalty=0.0` for pure relevance ranking.
    """
    if not candidates:
        return []

    # Only default to active diversity when mode == "always"; "auto" applies it via intent_gate.
    default_div_active = (settings.retrieval_diversity_mode or "auto").strip().lower() == "always"
    eff_max_per_doc = (
        (settings.retrieval_max_chunks_per_doc if default_div_active else 0)
        if max_chunks_per_doc is None
        else max_chunks_per_doc
    )
    eff_penalty = (
        (settings.retrieval_doc_diversity_penalty if default_div_active else 0.0)
        if doc_diversity_penalty is None
        else doc_diversity_penalty
    )
    eff_ratio = (
        settings.retrieval_diversity_min_score_ratio
        if diversity_min_score_ratio is None
        else diversity_min_score_ratio
    )

    q_lower = question.lower().strip()
    q_tokens = _tokenize(q_lower)
    q_bigrams = [f"{q_tokens[i]} {q_tokens[i + 1]}" for i in range(len(q_tokens) - 1)]

    max_rrf = max((c.rrf_score for c in candidates), default=1.0) or 1.0

    filtered: List[RankedChunk] = []
    for rc in candidates:
        if rc.vector_score < min_vector_score and rc.keyword_score < min_keyword_score:
            continue
        content_lower = (rc.chunk.content or "").lower()
        bigram_hits = sum(1 for bg in q_bigrams if bg in content_lower)
        bigram_bonus = min(1.0, bigram_hits / max(1, len(q_bigrams))) if q_bigrams else 0.0
        norm_rrf = rc.rrf_score / max_rrf

        rc.final_score = (
            0.50 * rc.vector_score
            + 0.25 * rc.keyword_score
            + 0.15 * norm_rrf
            + 0.10 * bigram_bonus
        )
        filtered.append(rc)

    filtered.sort(key=lambda x: x.final_score, reverse=True)

    # First deduplicate overlapping chunks in pure relevance order
    deduped: List[RankedChunk] = []
    for rc in filtered:
        if any(_jaccard_similarity(rc.chunk.content, prev.chunk.content) > 0.78 for prev in deduped):
            continue
        deduped.append(rc)

    if not deduped or (eff_max_per_doc <= 0 and eff_penalty <= 0.0):
        return deduped[:top_k]

    best_score = deduped[0].final_score
    relevance_floor = best_score * eff_ratio

    selected: List[RankedChunk] = []
    deferred: List[RankedChunk] = []
    doc_counts: Dict[uuid.UUID, int] = {}
    remaining = list(deduped)

    # Pass 1: relevance-gated greedy selection with soft per-doc penalty and optional cap
    while remaining and len(selected) < top_k:
        best_idx = -1
        best_adj = -1.0
        for i, rc in enumerate(remaining):
            did = getattr(rc.chunk, "document_id", None)
            cnt = doc_counts.get(did, 0) if did is not None else 0
            if did is not None and eff_max_per_doc > 0 and cnt >= eff_max_per_doc:
                continue
            penalty = eff_penalty * cnt if (did is not None and eff_penalty > 0.0 and rc.final_score >= relevance_floor) else 0.0
            # Keep penalty from letting weak noise outrank a strongly superior chunk
            adj = rc.final_score - penalty
            if adj > best_adj:
                best_adj = adj
                best_idx = i
        if best_idx < 0:
            break
        chosen = remaining.pop(best_idx)
        selected.append(chosen)
        chosen_did = getattr(chosen.chunk, "document_id", None)
        if chosen_did is not None:
            doc_counts[chosen_did] = doc_counts.get(chosen_did, 0) + 1

    # Pass 2: backfill any remaining slots in pure relevance order (never starve single-paper queries)
    if len(selected) < top_k and remaining:
        for rc in remaining:
            selected.append(rc)
            if len(selected) >= top_k:
                break

    return selected


async def _retrieve_postgres(
    question: str,
    query_vector: List[float],
    allowed_doc_ids: List[uuid.UUID],
    candidate_k: int,
    db: AsyncSession,
) -> tuple[List[DocumentChunk], Dict[uuid.UUID, float], Dict[uuid.UUID, float], List[uuid.UUID], List[uuid.UUID]]:
    """Uses native PostgreSQL pgvector cosine distance + tsvector FTS."""
    doc_id_strs = [str(d) for d in allowed_doc_ids]
    qvec_literal = "[" + ",".join(f"{x:.6f}" for x in query_vector) + "]"

    vec_sql = text("""
        SELECT id, 1 - (embedding <=> CAST(:qvec AS vector)) AS sim
        FROM document_chunks
        WHERE document_id = ANY(CAST(:doc_ids AS uuid[]))
          AND embedding IS NOT NULL
        ORDER BY embedding <=> CAST(:qvec AS vector)
        LIMIT :lim
    """)
    vec_rows = (
        await db.execute(vec_sql, {"qvec": qvec_literal, "doc_ids": doc_id_strs, "lim": candidate_k})
    ).all()
    vec_scores = {uuid.UUID(str(r[0])): float(r[1] or 0.0) for r in vec_rows}
    vec_ranked = [uuid.UUID(str(r[0])) for r in vec_rows]

    kw_sql = text("""
        SELECT id, ts_rank_cd(to_tsvector('english', content), plainto_tsquery('english', :q)) AS rank_score
        FROM document_chunks
        WHERE document_id = ANY(CAST(:doc_ids AS uuid[]))
          AND to_tsvector('english', content) @@ plainto_tsquery('english', :q)
        ORDER BY rank_score DESC
        LIMIT :lim
    """)
    kw_rows = (
        await db.execute(kw_sql, {"q": question, "doc_ids": doc_id_strs, "lim": candidate_k})
    ).all()
    kw_scores = {uuid.UUID(str(r[0])): float(r[1] or 0.0) for r in kw_rows}
    # Normalize ts_rank_cd to [0, 1]
    if kw_scores:
        max_kw = max(kw_scores.values()) or 1.0
        kw_scores = {k: v / max_kw for k, v in kw_scores.items()}
    kw_ranked = [uuid.UUID(str(r[0])) for r in kw_rows]

    all_ids = list(set(vec_ranked) | set(kw_ranked))
    if not all_ids:
        return [], vec_scores, kw_scores, vec_ranked, kw_ranked

    chunks = list((await db.execute(select(DocumentChunk).where(DocumentChunk.id.in_(all_ids)))).scalars().all())
    return chunks, vec_scores, kw_scores, vec_ranked, kw_ranked


async def hybrid_retrieve_chunks(
    question: str,
    query_vector: List[float],
    allowed_doc_ids: List[uuid.UUID],
    db: AsyncSession,
    top_k: int = 8,
    candidate_k: int = 24,
    max_chunks_per_doc: Optional[int] = None,
    doc_diversity_penalty: Optional[float] = None,
    diversity_min_score_ratio: Optional[float] = None,
) -> tuple[List[RankedChunk], str]:
    """Hybrid dense vector + keyword retrieval with RRF fusion and reranking.
    Uses native pgvector + PostgreSQL FTS when connected to Postgres; falls back cleanly on SQLite.
    """
    if not allowed_doc_ids:
        return [], "none"

    bind = db.get_bind()
    dialect = bind.dialect.name if bind is not None else "sqlite"
    retrieval_mode = "sqlite_hybrid_rrf"

    chunks: List[DocumentChunk] = []
    vec_scores: Dict[uuid.UUID, float] = {}
    kw_scores: Dict[uuid.UUID, float] = {}
    vec_ranked: List[uuid.UUID] = []
    kw_ranked: List[uuid.UUID] = []

    if dialect == "postgresql":
        try:
            chunks, vec_scores, kw_scores, vec_ranked, kw_ranked = await _retrieve_postgres(
                question, query_vector, allowed_doc_ids, candidate_k, db
            )
            retrieval_mode = "pgvector_fts_rrf"
        except Exception as pg_err:
            logger.warning(f"postgres_hybrid_fallback_to_python error={pg_err}")
            dialect = "sqlite"

    if dialect != "postgresql":
        q_tokens = _tokenize(question)
        all_chunks = list(
            (await db.execute(select(DocumentChunk).where(DocumentChunk.document_id.in_(allowed_doc_ids)))).scalars().all()
        )
        for c in all_chunks:
            emb = _parse_embedding(c.embedding)
            vec_scores[c.id] = cosine_similarity(query_vector, emb) if len(emb) > 0 else 0.0
            kw_scores[c.id] = _keyword_score(q_tokens, (c.content or "").lower())

        vec_ranked = [c.id for c in sorted(all_chunks, key=lambda x: vec_scores.get(x.id, 0.0), reverse=True)[:candidate_k]]
        kw_ranked = [
            c.id for c in sorted(all_chunks, key=lambda x: kw_scores.get(x.id, 0.0), reverse=True)[:candidate_k]
            if kw_scores.get(c.id, 0.0) > 0.0
        ]
        keep_ids = set(vec_ranked) | set(kw_ranked)
        chunks = [c for c in all_chunks if c.id in keep_ids]

    if not chunks:
        return [], retrieval_mode

    rrf_scores = rrf_fuse(vec_ranked, kw_ranked, k=60)
    candidates = [
        RankedChunk(
            chunk=c,
            vector_score=vec_scores.get(c.id, 0.0),
            keyword_score=kw_scores.get(c.id, 0.0),
            rrf_score=rrf_scores.get(c.id, 0.0),
        )
        for c in chunks
    ]
    return (
        rerank_and_deduplicate(
            question,
            candidates,
            top_k=top_k,
            max_chunks_per_doc=max_chunks_per_doc,
            doc_diversity_penalty=doc_diversity_penalty,
            diversity_min_score_ratio=diversity_min_score_ratio,
        ),
        retrieval_mode,
    )
