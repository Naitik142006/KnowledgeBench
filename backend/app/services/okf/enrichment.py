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
    provenance_map: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    cross_doc_relations_used: int = 0
    untraceable_skipped: int = 0


def _lexical_concept_match(query_tokens: Set[str], concept: OKFConcept) -> float:
    if not query_tokens:
        return 0.0
    title_tokens = set(_tokenize(f"{concept.title} {concept.identifier.replace('-', ' ')}"))
    if not title_tokens:
        return 0.0
    overlap = len(query_tokens & title_tokens)
    return overlap / len(title_tokens) if overlap else 0.0


def _safe_uuid(raw: Any) -> uuid.UUID | None:
    try:
        return raw if isinstance(raw, uuid.UUID) else uuid.UUID(str(raw))
    except (ValueError, TypeError):
        return None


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
    use_chunk_provenance: bool = True,
) -> OKFEnrichmentResult:
    """Matches OKF concepts semantically (falling back to lexical match if embeddings are missing),
    traverses validated/active intra- and cross-document relations, and expands retrieval with
    TRACEABLE provenance chunks (`source_chunk_ids` / `evidence_chunk_ids`) rather than blindly
    re-scanning whole documents.

    Set `use_chunk_provenance=False` only for historical v1 benchmark comparison.
    """
    if not allowed_doc_ids:
        return OKFEnrichmentResult()

    allowed_doc_set = set(allowed_doc_ids)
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
        if len(emb) > 0 and query_vector is not None and len(query_vector) > 0:
            score = cosine_similarity(query_vector, emb)
            # Require either a very strong semantic match (>= 0.80) OR semantic match + lexical anchor overlap.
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
            "id": str(c.id),
            "name": c.title,
            "identifier": c.identifier,
            "type": c.concept_type,
            "document_id": str(c.document_id) if c.document_id else None,
            "source_chunk_ids": list(c.source_chunk_ids or []),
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

    def _is_cross_doc(rel: OKFRelation) -> bool:
        sc = concept_by_id.get(rel.source_concept_id)
        tc = concept_by_id.get(rel.target_concept_id)
        return bool(sc and tc and sc.document_id and tc.document_id and sc.document_id != tc.document_id)

    # Prefer validated cross-document relations first, then validated intra-doc relations
    status_priority = {"validated": 3, "weak_evidence": 2, "unvalidated": 1}
    scoped_rels.sort(
        key=lambda r: (
            status_priority.get(r.validation_status, 0),
            1 if _is_cross_doc(r) else 0,
            r.weight or 0.0,
        ),
        reverse=True,
    )
    scoped_rels = scoped_rels[:max_relations]

    if not scoped_rels:
        return OKFEnrichmentResult(
            is_enriched=False,
            activated_concepts=activated_concepts,
        )

    rel_items: List[Dict[str, Any]] = []
    triple_lines: List[str] = []
    neighbor_doc_ids: Set[uuid.UUID] = set()
    # Map chunk UUID -> strongest provenance reason supporting it
    provenance_candidates: Dict[uuid.UUID, Dict[str, Any]] = {}
    cross_doc_count = 0

    def _register_chunk_prov(raw_cid: Any, reason: Dict[str, Any]) -> None:
        cid = _safe_uuid(raw_cid)
        if not cid or cid in existing_chunk_ids:
            return
        if cid not in provenance_candidates:
            provenance_candidates[cid] = reason

    for r in scoped_rels:
        src_c = concept_by_id.get(r.source_concept_id)
        tgt_c = concept_by_id.get(r.target_concept_id)
        is_cross = bool(src_c and tgt_c and src_c.document_id != tgt_c.document_id)
        if is_cross:
            cross_doc_count += 1

        evidence = r.evidence_reference or r.description or "Extracted from indexed document"
        src_doc_id = str(r.source_document_id or (src_c.document_id if src_c else "")) or None
        tgt_doc_id = str(r.target_document_id or (tgt_c.document_id if tgt_c else "")) or None
        ev_chunks = list(r.evidence_chunk_ids or [])

        rel_items.append({
            "source": r.source_identifier,
            "target": r.target_identifier,
            "relation_type": r.relation_type,
            "validation_status": r.validation_status,
            "is_cross_document": is_cross,
            "source_document_id": src_doc_id,
            "target_document_id": tgt_doc_id,
            "evidence_chunk_ids": ev_chunks,
            "evidence": evidence,
        })
        cross_tag = " [cross-doc]" if is_cross else ""
        triple_lines.append(
            f"- '{r.source_identifier}' {r.relation_type.replace('_', ' ')} '{r.target_identifier}'"
            f"{cross_tag} [{r.validation_status}] (Evidence: {evidence})"
        )

        # Collect connected neighbor documents & verified chunk-level provenance pointers
        for cid_concept in (r.source_concept_id, r.target_concept_id):
            c_obj = concept_by_id.get(cid_concept)
            if c_obj and c_obj.document_id and c_obj.document_id in allowed_doc_set:
                neighbor_doc_ids.add(c_obj.document_id)
                for raw_ch_id in (c_obj.source_chunk_ids or []):
                    _register_chunk_prov(raw_ch_id, {
                        "origin": "concept_provenance",
                        "concept_identifier": c_obj.identifier,
                        "document_id": str(c_obj.document_id),
                        "relation": f"{r.source_identifier} -> {r.target_identifier}",
                        "relation_type": r.relation_type,
                        "is_cross_document": is_cross,
                    })

        for raw_ch_id in ev_chunks:
            _register_chunk_prov(raw_ch_id, {
                "origin": "relation_evidence",
                "relation": f"{r.source_identifier} -> {r.target_identifier}",
                "relation_type": r.relation_type,
                "is_cross_document": is_cross,
                "validation_status": r.validation_status,
            })

    expanded_chunks: List[RankedChunk] = []
    provenance_map: Dict[str, Dict[str, Any]] = {}
    untraceable_skipped = 0

    if use_chunk_provenance:
        # Strict chunk-level provenance retrieval: ONLY fetch verified chunk IDs linked
        # from matched/connected concepts and relations — never blindly scan whole docs!
        if provenance_candidates and max_expanded_chunks > 0:
            prov_chunks = list(
                (
                    await db.execute(
                        select(DocumentChunk).where(
                            DocumentChunk.id.in_(list(provenance_candidates.keys()))
                            & DocumentChunk.document_id.in_(list(allowed_doc_set))
                        )
                    )
                ).scalars().all()
            )
            candidates: List[RankedChunk] = []
            for ch in prov_chunks:
                if ch.id in existing_chunk_ids or ch.document_id not in allowed_doc_set:
                    untraceable_skipped += 1
                    continue
                emb = _parse_embedding(ch.embedding)
                sim = cosine_similarity(query_vector, emb) if (len(emb) > 0 and query_vector is not None and len(query_vector) > 0) else 0.0
                if sim >= min_expanded_chunk_score:
                    prov_info = provenance_candidates.get(ch.id, {})
                    candidates.append(
                        RankedChunk(chunk=ch, vector_score=sim, final_score=sim, via_okf=True)
                    )
                    provenance_map[str(ch.id)] = prov_info
            # Prioritize cross-document evidence chunks when similarity is comparable
            candidates.sort(
                key=lambda x: (
                    x.final_score + (0.04 if provenance_map.get(str(x.chunk.id), {}).get("is_cross_document") else 0.0)
                ),
                reverse=True,
            )
            expanded_chunks = candidates[:max_expanded_chunks]
            kept_ids = {str(rc.chunk.id) for rc in expanded_chunks}
            provenance_map = {k: v for k, v in provenance_map.items() if k in kept_ids}
        else:
            untraceable_skipped = len(neighbor_doc_ids)
    else:
        # Legacy v1 whole-document cosine scan (retained strictly for reproducible v1-vs-v2 comparison)
        if neighbor_doc_ids and max_expanded_chunks > 0:
            neighbor_chunks = list(
                (
                    await db.execute(
                        select(DocumentChunk).where(DocumentChunk.document_id.in_(list(neighbor_doc_ids)))
                    )
                ).scalars().all()
            )
            candidates = []
            for ch in neighbor_chunks:
                if ch.id in existing_chunk_ids:
                    continue
                emb = _parse_embedding(ch.embedding)
                sim = cosine_similarity(query_vector, emb) if (len(emb) > 0 and query_vector is not None and len(query_vector) > 0) else 0.0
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
        provenance_map=provenance_map,
        cross_doc_relations_used=cross_doc_count,
        untraceable_skipped=untraceable_skipped,
    )
