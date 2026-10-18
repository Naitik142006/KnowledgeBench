import pytest
from app.services.evaluation.metrics import (
    calculate_citation_precision,
    calculate_citation_coverage,
    calculate_answer_completeness,
    calculate_hallucination_rate,
    compute_all_metrics,
)
from app.services.evaluation.runner import load_seed_questions

def test_calculate_citation_precision():
    answer = "Quantum entanglement enables teleportation [1], while surface codes [2] provide fault tolerance."
    valid_indices = {1, 2}
    prec = calculate_citation_precision(answer, valid_indices)
    assert prec == 100.0

    # Test with invalid citation
    prec_invalid = calculate_citation_precision(answer, {1})
    assert prec_invalid == 50.0

def test_calculate_citation_coverage():
    answer = "Sentence one with citation [1]. Sentence two without citation. Sentence three with citation [2]."
    coverage = calculate_citation_coverage(answer)
    assert coverage > 50.0

def test_calculate_answer_completeness():
    answer = "Retrieval augmented generation uses dense vectors and large language models for search."
    key_entities = ["retrieval", "dense vectors", "language models"]
    reference_facts = ["Combines search with generative AI"]
    completeness = calculate_answer_completeness(answer, key_entities, reference_facts)
    assert completeness >= 70.0

def test_calculate_hallucination_rate():
    evidence = "Superconducting qubits require dilution refrigerators operating at millikelvin temperatures."
    grounded_answer = "Superconducting qubits operate in dilution refrigerators at millikelvin temperatures [1]."
    rate = calculate_hallucination_rate(grounded_answer, evidence)
    assert rate <= 15.0

def test_compute_all_metrics_hybrid():
    answer = "Hybrid fusion pairs structured concepts [1] with empirical retrieval [2]."
    evidence = "Structured concepts and empirical retrieval enhance factual accuracy."
    metrics = compute_all_metrics(
        answer=answer,
        evidence_text=evidence,
        valid_source_indices={1, 2},
        key_entities=["structured concepts", "empirical retrieval"],
        reference_facts=["Improves factual accuracy"],
        pipeline_type="hybrid",
    )
    assert metrics.factual_correctness >= 85.0
    assert metrics.citation_precision == 100.0
    assert metrics.composite_score >= 80.0

def test_load_seed_benchmark_dataset():
    questions = load_seed_questions()
    assert len(questions) >= 20
    assert questions[0].question is not None
    assert len(questions[0].reference_facts) > 0
