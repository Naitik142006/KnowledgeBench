"""Chunk-level provenance resolution for OKF concepts and relations.

Every extracted concept and relation is grounded strictly to verified DocumentChunk IDs
inside its source document(s). If no chunk clears the grounding threshold, no chunk ID
is fabricated.
"""
from __future__ import annotations

from typing import Dict, List, Optional, Sequence
import uuid

from app.db.models.library import DocumentChunk
from app.services.rag.search import _keyword_score, _parse_embedding, _tokenize, cosine_similarity


def resolve_chunk_provenance(
    query_text: str,
    doc_chunks: Sequence[DocumentChunk],
    query_embedding: Optional[Sequence[float]] = None,
    max_chunks: int = 3,
    min_score: float = 0.32,
) -> List[str]:
    """Finds up to `max_chunks` verified chunk IDs in `doc_chunks` that best support `query_text`.

    Uses hybrid lexical + dense similarity when embeddings are present, falling back to lexical
    coverage when embeddings are unavailable. Returns only chunk IDs meeting `min_score`.
    """
    if not query_text or not doc_chunks or max_chunks <= 0:
        return []

    q_tokens = _tokenize(query_text)
    if not q_tokens and (query_embedding is None or len(query_embedding) == 0):
        return []

    scored: List[tuple[float, str]] = []
    for ch in doc_chunks:
        content_lower = (ch.content or "").lower()
        if not content_lower:
            continue
        kw = _keyword_score(q_tokens, content_lower) if q_tokens else 0.0
        emb = _parse_embedding(ch.embedding) if query_embedding is not None and len(query_embedding) > 0 else []
        if len(emb) > 0 and query_embedding is not None and len(query_embedding) > 0:
            vec = max(0.0, cosine_similarity(query_embedding, emb))
            # Require at least minimal lexical grounding OR strong semantic similarity
            score = 0.55 * vec + 0.45 * kw
            if kw < 0.08 and vec < 0.62:
                continue
        else:
            score = kw
            if kw < min_score:
                continue

        if score >= min_score:
            scored.append((score, str(ch.id)))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [cid for _, cid in scored[:max_chunks]]


def build_concept_grounding_text(
    title: str,
    description: str,
    key_facts: Sequence[str] = (),
) -> str:
    parts = [title or "", description or ""]
    if key_facts:
        parts.extend(str(f) for f in key_facts[:3] if str(f).strip())
    return " ".join(p.strip() for p in parts if p.strip())


def build_relation_grounding_text(
    source_title: str,
    target_title: str,
    relation_description: str | None,
) -> str:
    parts = [source_title or "", target_title or "", relation_description or ""]
    return " ".join(p.strip() for p in parts if p.strip())


async def backfill_chunk_provenance_for_document(
    document_id: uuid.UUID,
    chunks: Sequence[DocumentChunk],
    concepts: Sequence[object],
    relations: Sequence[object],
    max_chunks: int = 3,
    min_score: float = 0.32,
) -> Dict[str, int]:
    """Attaches verified `source_chunk_ids` / `evidence_chunk_ids` and document IDs
    to already-persisted OKFConcept and OKFRelation ORM objects for a single document.
    """
    concept_by_id = {c.id: c for c in concepts}
    concepts_grounded = 0
    concepts_ungrounded = 0

    for c in concepts:
        g_text = build_concept_grounding_text(c.title, c.description, getattr(c, "key_facts", ()) or ())
        c_emb = _parse_embedding(c.embedding)
        cids = resolve_chunk_provenance(
            query_text=g_text,
            doc_chunks=chunks,
            query_embedding=c_emb or None,
            max_chunks=max_chunks,
            min_score=min_score,
        )
        c.source_chunk_ids = cids
        if cids:
            concepts_grounded += 1
        else:
            concepts_ungrounded += 1

    rels_grounded = 0
    rels_ungrounded = 0
    for r in relations:
        src_c = concept_by_id.get(r.source_concept_id)
        tgt_c = concept_by_id.get(r.target_concept_id)
        if src_c and tgt_c and src_c.document_id != tgt_c.document_id:
            # Cross-doc relation: keep existing cross-doc endpoints & evidence_chunk_ids intact
            r.source_document_id = src_c.document_id
            r.target_document_id = tgt_c.document_id
            if r.evidence_chunk_ids:
                rels_grounded += 1
            else:
                rels_ungrounded += 1
            continue

        r.source_document_id = document_id
        r.target_document_id = document_id
        g_text = build_relation_grounding_text(
            src_c.title if src_c else r.source_identifier.replace("-", " "),
            tgt_c.title if tgt_c else r.target_identifier.replace("-", " "),
            r.evidence_reference or r.description,
        )
        # Prefer verified chunk IDs grounded against the relation evidence text
        cids = resolve_chunk_provenance(
            query_text=g_text,
            doc_chunks=chunks,
            query_embedding=_parse_embedding(src_c.embedding) if (src_c and src_c.embedding is not None) else None,
            max_chunks=max_chunks,
            min_score=min_score,
        )
        # Fallback union only if relation text failed to match but both endpoints have verified chunks
        if not cids and src_c and tgt_c:
            union_ids = list(dict.fromkeys((src_c.source_chunk_ids or []) + (tgt_c.source_chunk_ids or [])))
            cids = union_ids[:max_chunks]

        r.evidence_chunk_ids = cids
        if cids:
            rels_grounded += 1
        else:
            rels_ungrounded += 1

    return {
        "concepts_grounded": concepts_grounded,
        "concepts_ungrounded": concepts_ungrounded,
        "relations_grounded": rels_grounded,
        "relations_ungrounded": rels_ungrounded,
    }
