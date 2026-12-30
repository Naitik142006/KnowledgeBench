import uuid
from types import SimpleNamespace
from app.services.evaluation.benchmark import (
    precision_at_k,
    recall_at_k,
    hit_rate_at_k,
    reciprocal_rank,
    ndcg_at_k,
    percentage_improvement,
    percentile,
    _merge_and_rerank_fixed_k,
    citation_validity_score,
    claim_citation_coverage,
)
from app.services.rag.search import RankedChunk


def test_retrieval_metrics_exact_math():
    retrieved = ["d1", "d2", "d3", "d4"]
    relevant = {"d2", "d4"}

    assert precision_at_k(retrieved, relevant, k=2) == 0.5
    assert recall_at_k(retrieved, relevant, k=2) == 0.5
    assert recall_at_k(retrieved, relevant, k=4) == 1.0
    assert reciprocal_rank(retrieved, relevant) == 0.5  # first hit at rank 2
    assert reciprocal_rank(["x", "y"], relevant) == 0.0
    assert precision_at_k([], relevant, k=5) == 0.0


def test_citation_validity_catches_hallucinated_numbers():
    answer = "Graph RAG improves global QA [1, 2] and reduces omission [3]. It beats all baselines [99]."
    res = citation_validity_score(answer, valid_source_numbers={1, 2, 3})
    assert res["cited_count"] == 4
    assert res["valid_count"] == 3
    assert res["invalid_numbers"] == [99]
    assert abs(res["validity_rate"] - (3 / 4)) < 1e-3

    # When no citations exist, validity_rate is honestly None (not 100% or 0%)
    empty = citation_validity_score("Plain answer without citations.", {1, 2})
    assert empty["validity_rate"] is None


def test_claim_citation_coverage():
    answer = (
        "## Key Findings\n"
        "Graph RAG constructs entity graphs over source documents [1, 2]. "
        "It uses community summaries for global queries [2]. "
        "However, indexing incurs higher upfront token costs."
    )
    cov = claim_citation_coverage(answer)
    assert abs(cov - (2 / 3)) < 1e-3


def test_hit_rate_ndcg_pct_and_percentile():
    retrieved = ["c1", "c2", "c3", "c4", "c5"]
    assert hit_rate_at_k(retrieved, {"c4"}, k=5) == 1.0
    assert hit_rate_at_k(retrieved, {"c4"}, k=3) == 0.0
    assert hit_rate_at_k(retrieved, set(), k=5) == 0.0

    grades = {"c1": 2.0, "c3": 1.0}
    assert ndcg_at_k(["c1", "c3"], grades, k=5) == 1.0
    assert 0.0 < ndcg_at_k(["c3", "c1"], grades, k=5) < 1.0
    assert ndcg_at_k(["x"], grades, k=5) == 0.0

    assert percentage_improvement(0.8, 1.0) == 25.0
    assert percentage_improvement(0.0, 0.5) is None
    assert percentile([10.0, 20.0, 30.0, 40.0, 50.0], 95.0) == 48.0


def test_merge_and_rerank_enforces_strict_fixed_k():
    base_texts = [
        "alpha retrieval vector dense cosine similarity scoring index",
        "alpha keyword sparse lexical inverted index matching frequency",
        "alpha fusion reciprocal ranking merging heterogeneous lists",
        "alpha chunking window token overlap sentence boundary split",
        "alpha citation grounding provenance page number verification",
    ]
    exp_texts = [
        "beta latent trajectory particle filter uncertainty horizon",
        "beta stratified retention invariant timescale continual memory",
        "beta cryptographic credential verifier decentralized agent identity",
    ]
    base = [
        RankedChunk(
            chunk=SimpleNamespace(id=uuid.uuid4(), content=txt),
            vector_score=0.70 - i * 0.05,
            keyword_score=0.50,
            rrf_score=0.03,
        )
        for i, txt in enumerate(base_texts)
    ]
    expanded = [
        RankedChunk(
            chunk=SimpleNamespace(id=uuid.uuid4(), content=txt),
            vector_score=0.92 - j * 0.02,
            keyword_score=0.0,
            rrf_score=0.0,
            via_okf=True,
        )
        for j, txt in enumerate(exp_texts)
    ]
    merged = _merge_and_rerank_fixed_k("alpha retrieval beta latent", base, expanded, k=5)
    assert len(merged) == 5
    # High-scoring expanded chunk legitimately earns a slot without exceeding K
    assert any(rc.via_okf for rc in merged)
