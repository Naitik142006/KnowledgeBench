"""Unit tests for V3 deterministic query-intent gating (intent_gate.py)."""
from app.services.rag.intent_gate import evaluate_diversity_gate


def test_single_document_factual_query_keeps_diversity_off():
    d = evaluate_diversity_gate(
        question="Which public test ledger is used to anchor decentralized identifiers?",
        okf_activated_concepts=[{"document_id": "doc-a", "match_score": 0.86}],
        okf_cross_doc_relations=0,
        mode="auto",
    )
    assert d.enable_diversity is False
    assert d.max_chunks_per_doc == 0
    assert d.doc_diversity_penalty == 0.0
    assert d.reasons == ["single_document_default"]


def test_comparative_multi_paper_query_enables_diversity():
    d = evaluate_diversity_gate(
        question="Compare how the two papers handle failure modes in world models.",
        okf_activated_concepts=[],
        okf_cross_doc_relations=0,
        mode="auto",
    )
    assert d.enable_diversity is True
    assert d.max_chunks_per_doc > 0
    assert "explicit_multi_paper_phrasing" in d.reasons


def test_cross_doc_okf_relation_with_synthesis_cue_enables_diversity():
    d = evaluate_diversity_gate(
        question="How do knowledge graphs and bridge-entity linking address retrieval limitations?",
        okf_activated_concepts=[
            {"document_id": "doc-1", "match_score": 0.82},
            {"document_id": "doc-2", "match_score": 0.81},
        ],
        okf_cross_doc_relations=1,
        mode="auto",
    )
    assert d.enable_diversity is True
    assert "cross_doc_okf_with_synthesis_cue" in d.reasons


def test_cross_doc_okf_without_synthesis_cue_stays_conservative():
    d = evaluate_diversity_gate(
        question="What is retrieval-augmented generation?",
        okf_activated_concepts=[{"document_id": "doc-1", "match_score": 0.85}],
        okf_cross_doc_relations=1,
        mode="auto",
    )
    assert d.enable_diversity is False
    assert d.reasons == ["single_document_default"]


def test_query_metadata_override_and_explicit_modes():
    d_meta = evaluate_diversity_gate(
        question="Summarize key findings.",
        query_metadata={"multi_document": True},
        mode="auto",
    )
    assert d_meta.enable_diversity is True
    assert "query_metadata_multi_document" in d_meta.reasons

    d_off = evaluate_diversity_gate(
        question="Compare both papers across all studies.",
        mode="off",
    )
    assert d_off.enable_diversity is False
    assert d_off.reasons == ["mode_off"]

    d_always = evaluate_diversity_gate(
        question="Simple fact lookup.",
        mode="always",
        active_max_chunks_per_doc=3,
        active_doc_diversity_penalty=0.08,
    )
    assert d_always.enable_diversity is True
    assert d_always.max_chunks_per_doc == 3
    assert d_always.doc_diversity_penalty == 0.08
