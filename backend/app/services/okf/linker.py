"""Conservative, evidence-preserving cross-document concept linker for OKF.

Links equivalent or strongly aligned OKFConcept records across distinct documents owned
by the same user without collapsing unrelated concepts or losing source-document provenance.
"""
from __future__ import annotations

import re
import uuid
from typing import Dict, List, Set, Tuple
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models.okf import OKFConcept, OKFRelation
from app.services.rag.search import _parse_embedding, _tokenize, cosine_similarity

CROSS_DOC_LINK_PREFIX = "[cross-doc-link]"

# Ultra-generic academic terms that should NOT alone trigger cross-paper merging
GENERIC_ACADEMIC_STOP = {
    "model", "models", "system", "systems", "method", "methods", "approach", "approaches",
    "framework", "frameworks", "learning", "analysis", "evaluation", "design", "study",
    "data", "based", "using", "research", "architecture", "mechanism", "limitation",
    "challenge", "challenges", "problem", "performance", "accuracy", "benchmark",
}


def _canonical_stem(raw: str) -> str:
    """Normalizes concept identifiers/titles so singular/plural and acronym suffixes match cleanly.
    Example: 'decentralized-identifiers' -> 'decentralized-identifier',
             'retrieval-augmented-generation-rag' -> 'retrieval-augmented-generation'.
    """
    text = re.sub(r"\([^)]*\)", " ", (raw or "").lower())
    tokens = [t for t in re.findall(r"[a-z0-9]+", text) if len(t) > 1]
    stemmed: List[str] = []
    for t in tokens:
        if len(t) > 4 and t.endswith("ies"):
            t = t[:-3] + "y"
        elif len(t) > 3 and t.endswith("s") and not t.endswith("ss"):
            t = t[:-1]
        stemmed.append(t)
    return "-".join(stemmed)


def _distinctive_tokens(concept: OKFConcept) -> Set[str]:
    text = f"{concept.title} {concept.identifier.replace('-', ' ')}"
    toks = {t for t in _tokenize(text) if t not in GENERIC_ACADEMIC_STOP}
    normalized: Set[str] = set()
    for t in toks:
        if len(t) > 4 and t.endswith("ies"):
            t = t[:-3] + "y"
        elif len(t) > 3 and t.endswith("s") and not t.endswith("ss"):
            t = t[:-1]
        normalized.add(t)
    return normalized


def _token_overlap(toks_a: Set[str], toks_b: Set[str]) -> Tuple[float, float, Set[str]]:
    if not toks_a or not toks_b:
        return 0.0, 0.0, set()
    shared = toks_a & toks_b
    if not shared:
        return 0.0, 0.0, set()
    jaccard = len(shared) / len(toks_a | toks_b)
    containment = len(shared) / min(len(toks_a), len(toks_b))
    return jaccard, containment, shared


def classify_cross_doc_link(
    c_a: OKFConcept,
    c_b: OKFConcept,
    min_cosine: float = 0.80,
    min_lexical: float = 0.25,
) -> Tuple[str | None, float, str]:
    """Decides whether two concepts from different documents should be linked.

    Returns (relation_type | None, weight, evidence_reference).
    Conservative rules prevent false merges across unrelated papers.
    """
    if not c_a.document_id or not c_b.document_id or c_a.document_id == c_b.document_id:
        return None, 0.0, ""

    stem_a = _canonical_stem(c_a.title or c_a.identifier)
    stem_b = _canonical_stem(c_b.title or c_b.identifier)
    id_stem_a = _canonical_stem(c_a.identifier)
    id_stem_b = _canonical_stem(c_b.identifier)

    emb_a = _parse_embedding(c_a.embedding)
    emb_b = _parse_embedding(c_b.embedding)
    sim = cosine_similarity(emb_a, emb_b) if (emb_a and emb_b) else 0.0

    toks_a = _distinctive_tokens(c_a)
    toks_b = _distinctive_tokens(c_b)
    jaccard, containment, shared = _token_overlap(toks_a, toks_b)

    # Rule 1: Exact canonical title or identifier match (requires at least 1 distinctive token)
    if (stem_a and stem_a == stem_b and toks_a) or (id_stem_a and id_stem_a == id_stem_b and toks_a):
        return (
            "same_as",
            round(max(0.92, sim), 4),
            f"{CROSS_DOC_LINK_PREFIX} Canonical concept match '{stem_a or id_stem_a}' "
            f"(cos={sim:.3f}, docs={c_a.document_id} <-> {c_b.document_id}).",
        )

    # Rule 2: Strong semantic similarity + distinctive lexical anchor overlap
    # (prevents linking generic or unrelated ML concepts purely on shared embedding space)
    if sim >= min_cosine and shared and (jaccard >= min_lexical or containment >= 0.50):
        # Upgrade to `same_as` only for very high similarity + strong lexical overlap + non-conflicting types
        if sim >= 0.88 and containment >= 0.50 and c_a.concept_type == c_b.concept_type:
            rel_type = "same_as"
        else:
            rel_type = "relates_to"
        return (
            rel_type,
            round(sim, 4),
            f"{CROSS_DOC_LINK_PREFIX} Aligned across papers via cos={sim:.3f}, "
            f"shared_terms={sorted(shared)}, jaccard={jaccard:.2f} "
            f"(docs={c_a.document_id} <-> {c_b.document_id}).",
        )

    # Rule 3: Very high pure semantic similarity (>= 0.88) when definitions describe the same mechanism
    if sim >= 0.88 and (len(shared) >= 1 or (c_a.concept_type == c_b.concept_type and sim >= 0.91)):
        return (
            "relates_to",
            round(sim, 4),
            f"{CROSS_DOC_LINK_PREFIX} High semantic alignment cos={sim:.3f} "
            f"(shared_terms={sorted(shared)}, docs={c_a.document_id} <-> {c_b.document_id}).",
        )

    return None, 0.0, ""


async def link_cross_document_concepts(
    allowed_doc_ids: List[uuid.UUID],
    db: AsyncSession,
    min_cosine: float | None = None,
    min_lexical: float | None = None,
) -> Dict[str, int]:
    """Idempotently discovers and stores cross-document OKFRelation links among concepts
    belonging to `allowed_doc_ids`. Preserves per-document concept records and chunk provenance.
    """
    if len(allowed_doc_ids) < 2:
        return {"links_created": 0, "same_as_links": 0, "relates_to_links": 0, "pairs_evaluated": 0}

    eff_cos = settings.okf_cross_doc_min_sim if min_cosine is None else min_cosine
    eff_lex = settings.okf_cross_doc_min_lexical if min_lexical is None else min_lexical

    concepts = list(
        (await db.execute(select(OKFConcept).where(OKFConcept.document_id.in_(allowed_doc_ids)))).scalars().all()
    )
    concept_ids = [c.id for c in concepts]
    if not concept_ids:
        return {"links_created": 0, "same_as_links": 0, "relates_to_links": 0, "pairs_evaluated": 0}

    # Remove stale auto-generated cross-doc links within this document scope (idempotent rebuild)
    await db.execute(
        delete(OKFRelation).where(
            OKFRelation.source_concept_id.in_(concept_ids)
            & OKFRelation.target_concept_id.in_(concept_ids)
            & OKFRelation.evidence_reference.like(f"{CROSS_DOC_LINK_PREFIX}%")
        )
    )

    same_as_count = 0
    relates_to_count = 0
    pairs_evaluated = 0
    seen_pairs: Set[Tuple[uuid.UUID, uuid.UUID]] = set()

    for i in range(len(concepts)):
        c_a = concepts[i]
        for j in range(i + 1, len(concepts)):
            c_b = concepts[j]
            if c_a.document_id == c_b.document_id:
                continue
            pair_key = (min(c_a.id, c_b.id), max(c_a.id, c_b.id))
            if pair_key in seen_pairs:
                continue
            seen_pairs.add(pair_key)
            pairs_evaluated += 1

            rel_type, weight, evidence_ref = classify_cross_doc_link(
                c_a, c_b, min_cosine=eff_cos, min_lexical=eff_lex
            )
            if not rel_type:
                continue

            combined_chunks = list(
                dict.fromkeys((c_a.source_chunk_ids or []) + (c_b.source_chunk_ids or []))
            )

            rel = OKFRelation(
                bundle_id=c_a.bundle_id,
                source_concept_id=c_a.id,
                target_concept_id=c_b.id,
                source_identifier=c_a.identifier,
                target_identifier=c_b.identifier,
                source_document_id=c_a.document_id,
                target_document_id=c_b.document_id,
                evidence_chunk_ids=combined_chunks,
                relation_type=rel_type,
                weight=weight,
                description=evidence_ref,
                evidence_reference=evidence_ref,
                validation_status="validated",
            )
            db.add(rel)
            if rel_type == "same_as":
                same_as_count += 1
            else:
                relates_to_count += 1

    await db.commit()
    return {
        "links_created": same_as_count + relates_to_count,
        "same_as_links": same_as_count,
        "relates_to_links": relates_to_count,
        "pairs_evaluated": pairs_evaluated,
    }
