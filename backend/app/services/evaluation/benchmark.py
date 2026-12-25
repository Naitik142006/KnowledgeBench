import re
import time
import uuid
from dataclasses import dataclass
from typing import Any, Dict, List, Sequence, Set
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.library import Document, CollectionDocument
from app.services.rag.embedder import embed_query
from app.services.rag.search import hybrid_retrieve_chunks
from app.services.okf.enrichment import enrich_with_okf


def precision_at_k(retrieved_ids: Sequence[str], relevant_ids: Set[str], k: int) -> float:
    if k <= 0 or not retrieved_ids:
        return 0.0
    top_k = list(retrieved_ids[:k])
    hits = sum(1 for rid in top_k if rid in relevant_ids)
    return round(hits / len(top_k), 4)


def recall_at_k(retrieved_ids: Sequence[str], relevant_ids: Set[str], k: int) -> float:
    if not relevant_ids:
        return 0.0
    top_k = set(retrieved_ids[:k])
    hits = len(top_k & relevant_ids)
    return round(hits / len(relevant_ids), 4)


def reciprocal_rank(retrieved_ids: Sequence[str], relevant_ids: Set[str]) -> float:
    if not relevant_ids:
        return 0.0
    for idx, rid in enumerate(retrieved_ids, start=1):
        if rid in relevant_ids:
            return round(1.0 / idx, 4)
    return 0.0


def _extract_cited_numbers(answer_text: str) -> List[int]:
    """Extracts all cited integers from bracketed references like [1] or [1, 2, 3]."""
    nums: List[int] = []
    for group in re.findall(r"\[(\d+(?:\s*,\s*\d+)*)\]", answer_text or ""):
        nums.extend(int(n) for n in re.findall(r"\d+", group))
    return nums


def citation_validity_score(answer_text: str, valid_source_numbers: Set[int]) -> Dict[str, Any]:
    """Checks whether inline [N] or [N, M] citations map to real retrieved source passages."""
    cited = _extract_cited_numbers(answer_text)
    if not cited:
        return {"cited_count": 0, "valid_count": 0, "invalid_numbers": [], "validity_rate": None}
    valid_count = sum(1 for n in cited if n in valid_source_numbers)
    invalid_nums = sorted({n for n in cited if n not in valid_source_numbers})
    return {
        "cited_count": len(cited),
        "valid_count": valid_count,
        "invalid_numbers": invalid_nums,
        "validity_rate": round(valid_count / len(cited), 4),
    }


def claim_citation_coverage(answer_text: str) -> float | None:
    """Fraction of non-heading substantive sentences containing at least one [N] citation."""
    if not answer_text or not answer_text.strip():
        return None
    lines = [
        ln.strip() for ln in answer_text.splitlines()
        if ln.strip() and not ln.strip().startswith("#")
    ]
    sentences = [s.strip() for ln in lines for s in re.split(r"(?<=[.!?])\s+", ln) if len(s.strip()) >= 25]
    if not sentences:
        return None
    cited_sentences = sum(1 for s in sentences if re.search(r"\[\d+(?:\s*,\s*\d+)*\]", s))
    return round(cited_sentences / len(sentences), 4)


@dataclass
class BenchmarkCase:
    question: str
    relevant_document_ids: List[str]


def _dedup_doc_ids(chunks: Sequence[Any]) -> List[str]:
    seen: Set[str] = set()
    ordered: List[str] = []
    for rc in chunks:
        did = str(rc.chunk.document_id)
        if did not in seen:
            seen.add(did)
            ordered.append(did)
    return ordered


async def compare_rag_vs_okf(
    cases: List[BenchmarkCase],
    user_id: uuid.UUID,
    db: AsyncSession,
    collection_id: uuid.UUID | None = None,
    k: int = 5,
) -> Dict[str, Any]:
    """Runs an honest apples-to-apples retrieval benchmark comparing Standard Hybrid RAG
    vs Hybrid RAG + OKF Enrichment on the exact same documents, queries, and embeddings.
    """
    doc_query = select(Document.id).where(Document.owner_id == user_id)
    if collection_id:
        doc_query = doc_query.join(CollectionDocument, Document.id == CollectionDocument.document_id).where(
            CollectionDocument.collection_id == collection_id
        )
    allowed_doc_ids = list((await db.execute(doc_query)).scalars().all())

    per_case: List[Dict[str, Any]] = []
    rag_p, rag_r, rag_mrr, rag_lat = [], [], [], []
    okf_p, okf_r, okf_mrr, okf_lat = [], [], [], []
    enriched_cases = 0

    for case in cases:
        relevant = set(case.relevant_document_ids)
        qvec = await embed_query(case.question)

        # Baseline: Standard Hybrid RAG
        t0 = time.perf_counter()
        rag_chunks, mode = await hybrid_retrieve_chunks(
            question=case.question,
            query_vector=qvec,
            allowed_doc_ids=allowed_doc_ids,
            db=db,
            top_k=k,
        )
        t_rag = round((time.perf_counter() - t0) * 1000, 2)
        rag_doc_ids = _dedup_doc_ids(rag_chunks)

        # Enriched: Hybrid RAG + Semantic OKF Enrichment + 1-hop Expansion
        t1 = time.perf_counter()
        existing_ids = {rc.chunk.id for rc in rag_chunks}
        enrichment = await enrich_with_okf(
            question=case.question,
            query_vector=qvec,
            allowed_doc_ids=allowed_doc_ids,
            existing_chunk_ids=existing_ids,
            db=db,
        )
        t_okf = round(t_rag + (time.perf_counter() - t1) * 1000, 2)
        okf_combined = list(rag_chunks) + list(enrichment.expanded_chunks)
        okf_doc_ids = _dedup_doc_ids(okf_combined)
        if enrichment.is_enriched:
            enriched_cases += 1

        rp, rr, rm = precision_at_k(rag_doc_ids, relevant, k), recall_at_k(rag_doc_ids, relevant, k), reciprocal_rank(rag_doc_ids, relevant)
        op, or_, om = precision_at_k(okf_doc_ids, relevant, k + len(enrichment.expanded_chunks)), recall_at_k(okf_doc_ids, relevant, k + len(enrichment.expanded_chunks)), reciprocal_rank(okf_doc_ids, relevant)

        rag_p.append(rp); rag_r.append(rr); rag_mrr.append(rm); rag_lat.append(t_rag)
        okf_p.append(op); okf_r.append(or_); okf_mrr.append(om); okf_lat.append(t_okf)

        per_case.append({
            "question": case.question,
            "retrieval_mode": mode,
            "okf_enriched": enrichment.is_enriched,
            "okf_expanded_chunks": len(enrichment.expanded_chunks),
            "standard_rag": {"precision_at_k": rp, "recall_at_k": rr, "mrr": rm, "latency_ms": t_rag},
            "rag_plus_okf": {"precision_at_k": op, "recall_at_k": or_, "mrr": om, "latency_ms": t_okf},
        })

    def _avg(vals: List[float]) -> float | None:
        return round(sum(vals) / len(vals), 4) if vals else None

    return {
        "k": k,
        "cases_evaluated": len(cases),
        "enriched_cases": enriched_cases,
        "standard_rag_summary": {
            "avg_precision_at_k": _avg(rag_p),
            "avg_recall_at_k": _avg(rag_r),
            "mrr": _avg(rag_mrr),
            "avg_latency_ms": _avg(rag_lat),
        },
        "rag_plus_okf_summary": {
            "avg_precision_at_k": _avg(okf_p),
            "avg_recall_at_k": _avg(okf_r),
            "mrr": _avg(okf_mrr),
            "avg_latency_ms": _avg(okf_lat),
        },
        "results": per_case,
    }
