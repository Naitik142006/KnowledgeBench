import uuid
from dataclasses import dataclass, field
from typing import Any, Dict, List, Set
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.library import DocumentChunk
from app.db.models.okf import OKFConcept, OKFRelation
from app.services.rag.search import RankedChunk, cosine_similarity, _parse_embedding, _tokenize


@dataclass
class OKFEnrichmentResult:
    is_enriched: bool = False
    activated_concepts: List[Dict[str, Any]] = field(default_factory=list)
    relations: List[Dict[str, Any]] = field(default_factory=list)
    triples_text: str = ""
    expanded_chunks: List[RankedChunk] = field(default_factory=list)


def _lexical_concept_match(query_tokens: Set[str], concept: OKFConcept) -> float:
    if not query_tokens:
        return 0.0
    title_tokens = set(_tokenize(f"{concept.title} {concept.identifier.replace('-', ' ')}"))
    if not title_tokens:
        return 0.0
    overlap = len(query_tokens & title_tokens)
    return overlap / len(title_tokens) if overlap else 0.0


async def enrich_with_okf(
    question: str,
    query_vector: List[float],
    allowed_doc_ids: List[uuid.UUID],
    existing_chunk_ids: Set[uuid.UUID],
    db: AsyncSession,
    max_concepts: int = 5,
    max_relations: int = 8,
    max_expanded_chunks: int = 3,
    min_semantic_score: float = 0.72,
    min_expanded_chunk_score: float = 0.65,
) -> OKFEnrichmentResult:
    """Matches OKF concepts semantically (falling back to lexical match if embeddings are missing),
    traverses validated/active relations, and expands retrieval with supporting chunks from
    connected papers when genuinely relevant.
    """
    if not allowed_doc_ids:
        return OKFEnrichmentResult()

    concepts = list(
        (await db.execute(select(OKFConcept).where(OKFConcept.document_id.in_(allowed_doc_ids)))).scalars().all()
    )
    if not concepts:
        return OKFEnrichmentResult()

    query_tokens = set(_tokenize(question))
    scored_concepts: List[tuple[float, OKFConcept]] = []
    concept_by_id: Dict[uuid.UUID, OKFConcept] = {}
    concept_by_identifier: Dict[str, List[OKFConcept]] = {}

    for c in concepts:
        concept_by_id[c.id] = c
        concept_by_identifier.setdefault(c.identifier, []).append(c)

        emb = _parse_embedding(c.embedding)
        lex = _lexical_concept_match(query_tokens, c)
        if emb and query_vector:
            score = cosine_similarity(query_vector, emb)
            # Prevent false activations across unrelated ML papers:
            # require either a very strong semantic match (>= 0.80) OR semantic match + lexical anchor overlap.
            if score >= 0.80 or (score >= min_semantic_score and lex >= 0.30):
                scored_concepts.append((score, c))
        elif lex >= 0.45:
            scored_concepts.append((lex, c))

    if not scored_concepts:
        return OKFEnrichmentResult()

    scored_concepts.sort(key=lambda x: x[0], reverse=True)
    matched = scored_concepts[:max_concepts]
    matched_ids = {c.id for _, c in matched}

    activated_concepts = [
        {
            "name": c.title,
            "type": c.concept_type,
            "description": c.description,
            "match_score": round(score, 3),
        }
        for score, c in matched
    ]

    # Fetch non-rejected relations connecting matched concepts within user's allowed concepts
    all_user_concept_ids = set(concept_by_id.keys())
    raw_rels = list(
        (
            await db.execute(
                select(OKFRelation).where(
                    (OKFRelation.source_concept_id.in_(matched_ids) | OKFRelation.target_concept_id.in_(matched_ids))
                    & (OKFRelation.validation_status != "rejected")
                )
            )
        ).scalars().all()
    )

    # Keep only relations whose both endpoints belong to the user's allowed documents
    scoped_rels = [
        r for r in raw_rels
        if (r.source_concept_id in all_user_concept_ids and r.target_concept_id in all_user_concept_ids)
    ]
    # Prefer validated relations first
    status_priority = {"validated": 3, "weak_evidence": 2, "unvalidated": 1}
    scoped_rels.sort(key=lambda r: (status_priority.get(r.validation_status, 0), r.weight or 0.0), reverse=True)
    scoped_rels = scoped_rels[:max_relations]

    if not scoped_rels:
        # Concepts matched, no useful relations — keep RAG un-enriched
        return OKFEnrichmentResult(
            is_enriched=False,
            activated_concepts=activated_concepts,
        )

    rel_items: List[Dict[str, Any]] = []
    triple_lines: List[str] = []
    neighbor_doc_ids: Set[uuid.UUID] = set()

    for r in scoped_rels:
        evidence = r.evidence_reference or r.description or "Extracted from indexed document"
        rel_items.append({
            "source": r.source_identifier,
            "target": r.target_identifier,
            "relation_type": r.relation_type,
            "validation_status": r.validation_status,
            "evidence": evidence,
        })
        triple_lines.append(
            f"- '{r.source_identifier}' {r.relation_type.replace('_', ' ')} '{r.target_identifier}' "
            f"[{r.validation_status}] (Evidence: {evidence})"
        )
        # Collect connected neighbor documents for 1-hop cross-paper chunk expansion
        for cid in (r.source_concept_id, r.target_concept_id):
            c_obj = concept_by_id.get(cid)
            if c_obj and c_obj.document_id and c_obj.document_id in allowed_doc_ids:
                neighbor_doc_ids.add(c_obj.document_id)

    # Pull supporting chunks from connected concepts across other papers
    expanded_chunks: List[RankedChunk] = []
    if neighbor_doc_ids and max_expanded_chunks > 0:
        neighbor_chunks = list(
            (
                await db.execute(
                    select(DocumentChunk).where(DocumentChunk.document_id.in_(list(neighbor_doc_ids)))
                )
            ).scalars().all()
        )
        candidates: List[RankedChunk] = []
        for ch in neighbor_chunks:
            if ch.id in existing_chunk_ids:
                continue
            emb = _parse_embedding(ch.embedding)
            sim = cosine_similarity(query_vector, emb) if (emb and query_vector) else 0.0
            if sim >= min_expanded_chunk_score:
                candidates.append(RankedChunk(chunk=ch, vector_score=sim, final_score=sim, via_okf=True))
        candidates.sort(key=lambda x: x.final_score, reverse=True)
        expanded_chunks = candidates[:max_expanded_chunks]

    return OKFEnrichmentResult(
        is_enriched=True,
        activated_concepts=activated_concepts,
        relations=rel_items,
        triples_text="\n".join(triple_lines),
        expanded_chunks=expanded_chunks,
    )
