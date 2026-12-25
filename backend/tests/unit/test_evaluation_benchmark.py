from app.services.evaluation.benchmark import (
    precision_at_k,
    recall_at_k,
    reciprocal_rank,
    citation_validity_score,
    claim_citation_coverage,
)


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
