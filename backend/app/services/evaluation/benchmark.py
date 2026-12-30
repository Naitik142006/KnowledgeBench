import math
import re
import statistics
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Set
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models.library import Document, CollectionDocument
from app.services.rag.embedder import embed_query
from app.services.rag.intent_gate import evaluate_diversity_gate
from app.services.rag.search import (
    RankedChunk,
    _keyword_score,
    _tokenize,
    hybrid_retrieve_chunks,
    rerank_and_deduplicate,
)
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


def hit_rate_at_k(retrieved_ids: Sequence[str], relevant_ids: Set[str], k: int) -> float:
    if k <= 0 or not relevant_ids or not retrieved_ids:
        return 0.0
    return 1.0 if any(rid in relevant_ids for rid in retrieved_ids[:k]) else 0.0


def reciprocal_rank(retrieved_ids: Sequence[str], relevant_ids: Set[str]) -> float:
    if not relevant_ids:
        return 0.0
    for idx, rid in enumerate(retrieved_ids, start=1):
        if rid in relevant_ids:
            return round(1.0 / idx, 4)
    return 0.0


def ndcg_at_k(
    retrieved_ids: Sequence[str],
    relevance_grades: Dict[str, float],
    k: int,
) -> float:
    """Computes normalized Discounted Cumulative Gain (nDCG@K) using exponential gain (2^rel - 1)."""
    if k <= 0 or not relevance_grades or not retrieved_ids:
        return 0.0

    def _dcg(gains: Sequence[float]) -> float:
        return sum(((2.0 ** g) - 1.0) / math.log2(rank + 1) for rank, g in enumerate(gains, start=1) if g > 0)

    actual_gains = [float(relevance_grades.get(rid, 0.0)) for rid in retrieved_ids[:k]]
    ideal_gains = sorted((float(v) for v in relevance_grades.values() if v > 0), reverse=True)[:k]
    idcg = _dcg(ideal_gains)
    if idcg == 0.0:
        return 0.0
    return round(_dcg(actual_gains) / idcg, 4)


def percentage_improvement(baseline: float | None, candidate: float | None) -> float | None:
    """Returns ((candidate - baseline) / baseline) * 100, or None if baseline is 0/None."""
    if baseline is None or candidate is None or baseline == 0.0:
        return None
    return round(((candidate - baseline) / baseline) * 100.0, 2)


def percentile(values: Sequence[float], pct: float) -> float | None:
    """Linear-interpolated percentile (e.g. pct=95 for P95)."""
    if not values:
        return None
    ordered = sorted(values)
    if len(ordered) == 1:
        return round(ordered[0], 4)
    pos = (len(ordered) - 1) * (pct / 100.0)
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    if lo == hi:
        return round(ordered[lo], 4)
    frac = pos - lo
    return round(ordered[lo] + (ordered[hi] - ordered[lo]) * frac, 4)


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
    relevant_chunk_ids: Optional[List[str]] = None
    relevance_grades: Optional[Dict[str, float]] = None  # chunk_id -> grade (or doc_id -> grade)
    category: str = "general"
    extra: Dict[str, Any] = field(default_factory=dict)


def _dedup_doc_ids(chunks: Sequence[Any]) -> List[str]:
    seen: Set[str] = set()
    ordered: List[str] = []
    for rc in chunks:
        did = str(rc.chunk.document_id)
        if did not in seen:
            seen.add(did)
            ordered.append(did)
    return ordered


def _merge_and_rerank_fixed_k(
    question: str,
    baseline_chunks: List[RankedChunk],
    expanded_chunks: List[RankedChunk],
    k: int,
    max_chunks_per_doc: Optional[int] = None,
    doc_diversity_penalty: Optional[float] = None,
    diversity_min_score_ratio: Optional[float] = None,
) -> List[RankedChunk]:
    """Fairly merges OKF-expanded chunks with Baseline RAG chunks using the EXACT SAME
    deduplication, keyword scoring, reranking, diversity, and final top-K cutoff.
    OKF never receives extra uncounted slots above K.
    """
    if not expanded_chunks:
        return list(baseline_chunks[:k])

    q_tokens = _tokenize(question)
    by_id: Dict[uuid.UUID, RankedChunk] = {rc.chunk.id: rc for rc in baseline_chunks}

    for ec in expanded_chunks:
        if ec.chunk.id in by_id:
            continue
        kw = _keyword_score(q_tokens, (ec.chunk.content or "").lower())
        # Give expanded candidates neutral RRF baseline (0.0) so they must genuinely score well
        # in the exact same rerank_and_deduplicate formula to earn one of the K final slots.
        by_id[ec.chunk.id] = RankedChunk(
            chunk=ec.chunk,
            vector_score=ec.vector_score,
            keyword_score=kw,
            rrf_score=ec.rrf_score,
            final_score=0.0,
            via_okf=True,
        )

    return rerank_and_deduplicate(
        question,
        list(by_id.values()),
        top_k=k,
        max_chunks_per_doc=max_chunks_per_doc,
        doc_diversity_penalty=doc_diversity_penalty,
        diversity_min_score_ratio=diversity_min_score_ratio,
    )


def _score_ranking(
    retrieved_ids: Sequence[str],
    relevant_set: Set[str],
    grades: Dict[str, float],
    k: int,
) -> Dict[str, float]:
    return {
        "precision_at_k": precision_at_k(retrieved_ids, relevant_set, k),
        "recall_at_k": recall_at_k(retrieved_ids, relevant_set, k),
        "hit_rate_at_k": hit_rate_at_k(retrieved_ids, relevant_set, k),
        "mrr": reciprocal_rank(retrieved_ids, relevant_set),
        "ndcg_at_k": ndcg_at_k(retrieved_ids, grades, k),
    }


def _summarize_metrics(rows: List[Dict[str, float]], latencies: List[float]) -> Dict[str, float | None]:
    def _avg(key: str) -> float | None:
        return round(sum(r[key] for r in rows) / len(rows), 4) if rows else None

    return {
        "avg_precision_at_k": _avg("precision_at_k"),
        "avg_recall_at_k": _avg("recall_at_k"),
        "hit_rate_at_k": _avg("hit_rate_at_k"),
        "mrr": _avg("mrr"),
        "avg_ndcg_at_k": _avg("ndcg_at_k"),
        "avg_latency_ms": round(statistics.mean(latencies), 4) if latencies else None,
        "median_latency_ms": round(statistics.median(latencies), 4) if latencies else None,
        "p95_latency_ms": percentile(latencies, 95.0) if len(latencies) >= 5 else None,
    }


async def compare_rag_vs_okf(
    cases: List[BenchmarkCase],
    user_id: uuid.UUID,
    db: AsyncSession,
    collection_id: uuid.UUID | None = None,
    k: int = 5,
    min_semantic_score: float = 0.72,
    min_expanded_chunk_score: float = 0.65,
    use_chunk_provenance: bool = True,
    max_chunks_per_doc: Optional[int] = None,
    doc_diversity_penalty: Optional[float] = None,
    diversity_min_score_ratio: Optional[float] = None,
) -> Dict[str, Any]:
    """Runs a strictly fair apples-to-apples retrieval benchmark comparing:
    - Pipeline A (Baseline Hybrid RAG): Vector + Keyword + RRF + Rerank + Dedup -> top K
    - Pipeline B (OKF-Enriched Hybrid RAG): Same inputs + OKF enrichment -> SAME rerank & dedup -> top K

    Both pipelines return at most K final results and are evaluated against identical ground truth.
    """
    doc_query = select(Document.id).where(Document.owner_id == user_id)
    if collection_id:
        doc_query = doc_query.join(CollectionDocument, Document.id == CollectionDocument.document_id).where(
            CollectionDocument.collection_id == collection_id
        )
    allowed_doc_ids = list((await db.execute(doc_query)).scalars().all())

    per_case: List[Dict[str, Any]] = []
    rag_doc_metrics: List[Dict[str, float]] = []
    okf_doc_metrics: List[Dict[str, float]] = []
    rag_chunk_metrics: List[Dict[str, float]] = []
    okf_chunk_metrics: List[Dict[str, float]] = []
    rag_lats: List[float] = []
    okf_lats: List[float] = []
    okf_overhead_lats: List[float] = []

    enriched_cases = 0
    cases_added_relevant = 0
    cases_added_irrelevant = 0

    for case in cases:
        relevant_docs = set(case.relevant_document_ids)
        relevant_chunks = set(case.relevant_chunk_ids) if case.relevant_chunk_ids is not None else None
        qvec = await embed_query(case.question)

        # Pipeline A: Baseline Hybrid RAG (strictly capped at K)
        t0 = time.perf_counter()
        rag_chunks, mode = await hybrid_retrieve_chunks(
            question=case.question,
            query_vector=qvec,
            allowed_doc_ids=allowed_doc_ids,
            db=db,
            top_k=k,
            max_chunks_per_doc=max_chunks_per_doc,
            doc_diversity_penalty=doc_diversity_penalty,
            diversity_min_score_ratio=diversity_min_score_ratio,
        )
        t_rag = round((time.perf_counter() - t0) * 1000, 3)

        # Pipeline B: Same retrieval + OKF enrichment + SAME rerank/dedup -> STRICTLY capped at K
        t1 = time.perf_counter()
        existing_ids = {rc.chunk.id for rc in rag_chunks}
        enrichment = await enrich_with_okf(
            question=case.question,
            query_vector=qvec,
            allowed_doc_ids=allowed_doc_ids,
            existing_chunk_ids=existing_ids,
            db=db,
            min_semantic_score=min_semantic_score,
            min_expanded_chunk_score=min_expanded_chunk_score,
            use_chunk_provenance=use_chunk_provenance,
        )
        okf_final = _merge_and_rerank_fixed_k(
            case.question,
            rag_chunks,
            enrichment.expanded_chunks,
            k=k,
            max_chunks_per_doc=max_chunks_per_doc,
            doc_diversity_penalty=doc_diversity_penalty,
            diversity_min_score_ratio=diversity_min_score_ratio,
        )
        t_okf_extra = round((time.perf_counter() - t1) * 1000, 3)
        t_okf_total = round(t_rag + t_okf_extra, 3)

        if enrichment.is_enriched:
            enriched_cases += 1

        # Evaluate document-level ranking (strictly top K unique docs)
        rag_doc_ids = _dedup_doc_ids(rag_chunks)[:k]
        okf_doc_ids = _dedup_doc_ids(okf_final)[:k]
        doc_grades = (
            {did: float(case.relevance_grades[did]) for did in relevant_docs if case.relevance_grades and did in case.relevance_grades}
            or {did: 1.0 for did in relevant_docs}
        )
        rd = _score_ranking(rag_doc_ids, relevant_docs, doc_grades, k)
        od = _score_ranking(okf_doc_ids, relevant_docs, doc_grades, k)
        rag_doc_metrics.append(rd)
        okf_doc_metrics.append(od)

        # Evaluate chunk-level ranking (when chunk ground truth exists)
        rag_chunk_ids = [str(rc.chunk.id) for rc in rag_chunks[:k]]
        okf_chunk_ids = [str(rc.chunk.id) for rc in okf_final[:k]]
        added_ids = [cid for cid in okf_chunk_ids if cid not in set(rag_chunk_ids)]
        added_rel = 0
        added_irrel = 0

        rc_score = None
        oc_score = None
        if relevant_chunks is not None:
            chunk_grades = (
                {cid: float(case.relevance_grades[cid]) for cid in relevant_chunks if case.relevance_grades and cid in case.relevance_grades}
                or {cid: 1.0 for cid in relevant_chunks}
            )
            rc_score = _score_ranking(rag_chunk_ids, relevant_chunks, chunk_grades, k)
            oc_score = _score_ranking(okf_chunk_ids, relevant_chunks, chunk_grades, k)
            rag_chunk_metrics.append(rc_score)
            okf_chunk_metrics.append(oc_score)
            added_rel = sum(1 for cid in added_ids if cid in relevant_chunks)
            added_irrel = sum(1 for cid in added_ids if cid not in relevant_chunks)
        else:
            added_doc_ids = [
                str(rc.chunk.document_id) for rc in okf_final[:k] if str(rc.chunk.id) in set(added_ids)
            ]
            added_rel = sum(1 for did in added_doc_ids if did in relevant_docs)
            added_irrel = sum(1 for did in added_doc_ids if did not in relevant_docs)

        if added_rel > 0:
            cases_added_relevant += 1
        if added_irrel > 0:
            cases_added_irrelevant += 1

        rag_lats.append(t_rag)
        okf_lats.append(t_okf_total)
        okf_overhead_lats.append(t_okf_extra)

        per_case.append({
            "question": case.question,
            "category": case.category,
            "retrieval_mode": mode,
            "okf_enriched": enrichment.is_enriched,
            "okf_expanded_candidates": len(enrichment.expanded_chunks),
            "okf_retained_in_top_k": len(added_ids),
            "okf_added_relevant": added_rel,
            "okf_added_irrelevant": added_irrel,
            "standard_rag_doc_ids": rag_doc_ids,
            "rag_plus_okf_doc_ids": okf_doc_ids,
            "standard_rag_chunk_ids": rag_chunk_ids,
            "rag_plus_okf_chunk_ids": okf_chunk_ids,
            "standard_rag": {**rd, "latency_ms": t_rag},
            "rag_plus_okf": {**od, "latency_ms": t_okf_total, "okf_overhead_ms": t_okf_extra},
            "standard_rag_chunk": rc_score,
            "rag_plus_okf_chunk": oc_score,
        })

    rag_summary = _summarize_metrics(rag_doc_metrics, rag_lats)
    okf_summary = _summarize_metrics(okf_doc_metrics, okf_lats)
    rag_chunk_summary = _summarize_metrics(rag_chunk_metrics, rag_lats) if rag_chunk_metrics else None
    okf_chunk_summary = _summarize_metrics(okf_chunk_metrics, okf_lats) if okf_chunk_metrics else None

    return {
        "k": k,
        "fair_fixed_k": True,
        "cases_evaluated": len(cases),
        "enriched_cases": enriched_cases,
        "cases_added_relevant": cases_added_relevant,
        "cases_added_irrelevant": cases_added_irrelevant,
        "avg_okf_overhead_ms": round(statistics.mean(okf_overhead_lats), 4) if okf_overhead_lats else None,
        "median_okf_overhead_ms": round(statistics.median(okf_overhead_lats), 4) if okf_overhead_lats else None,
        "standard_rag_summary": rag_summary,
        "rag_plus_okf_summary": okf_summary,
        "standard_rag_chunk_summary": rag_chunk_summary,
        "rag_plus_okf_chunk_summary": okf_chunk_summary,
        "results": per_case,
    }
