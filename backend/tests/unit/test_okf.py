import pytest
from app.schemas.okf import OKFConceptSchema, OKFRelationSchema, OKFBundleExtractionResult
from app.services.okf.extractor import generate_concept_markdown, split_corpus_into_sections
from app.services.okf.validator import validate_okf_bundle


def test_generate_concept_markdown():
    concept = OKFConceptSchema(
        identifier="quantum-teleportation",
        title='Quantum "Teleportation": Core',
        concept_type="mechanism",
        description="A technique for transferring quantum information between qubits using entanglement.",
        key_facts=[
            "Requires prior shared entanglement.",
            "Requires classical communication channel.",
        ],
        limitations=["Cannot transfer faster than light speed."],
        provenance_source_ids=["src-1", "src-2"],
        confidence_score=0.94,
        relations=[
            OKFRelationSchema(
                source_identifier="quantum-teleportation",
                target_identifier="quantum-entanglement",
                relation_type="depends_on",
                description="Relies fundamentally on Bell state pairs.",
            )
        ],
    )

    md = generate_concept_markdown(concept)
    assert 'id: "quantum-teleportation"' in md
    assert 'title: "Quantum \\"Teleportation\\": Core"' in md
    assert 'type: "mechanism"' in md
    assert "confidence: 0.94" in md
    assert "## Key Facts" in md
    assert "## Known Limitations & Challenges" in md
    assert "Cannot transfer faster than light speed." in md


def test_generate_concept_markdown_omits_null_confidence():
    concept = OKFConceptSchema(
        identifier="attention",
        title="Attention",
        concept_type="mechanism",
        description="Weighted aggregation over values.",
        confidence_score=None,
    )
    md = generate_concept_markdown(concept)
    assert "confidence:" not in md


def test_okf_bundle_schema_validation():
    bundle = OKFBundleExtractionResult(
        bundle_name="Quantum Computing Core",
        summary="Foundational quantum concepts",
        concepts=[
            OKFConceptSchema(
                identifier="qubit",
                title="Qubit",
                concept_type="entity",
                description="Basic unit of quantum information.",
                confidence_score=0.98,
            )
        ],
    )
    assert len(bundle.concepts) == 1
    assert bundle.concepts[0].identifier == "qubit"


def test_split_corpus_covers_full_document():
    # 50,000 char document should produce multiple sections spanning start to end
    marker_start = "INTRO_MARKER " + ("a" * 12000)
    marker_mid = "RESULTS_MARKER " + ("b" * 20000)
    marker_end = ("c" * 12000) + " LIMITATIONS_MARKER"
    corpus = marker_start + "\n" + marker_mid + "\n" + marker_end

    sections = split_corpus_into_sections(corpus, section_chars=6000, overlap_chars=400, max_sections=6)
    assert len(sections) == 6
    assert "INTRO_MARKER" in sections[0]
    assert "LIMITATIONS_MARKER" in sections[-1]


def test_validate_okf_bundle_drops_dangling_and_self_loops():
    bundle = OKFBundleExtractionResult(
        bundle_name="Graph RAG",
        summary="Validation test",
        concepts=[
            OKFConceptSchema(
                identifier="Graph RAG",  # will normalize to kebab-case
                title="Graph RAG",
                concept_type="architecture",
                description="Combines knowledge graphs with retrieval augmented generation.",
                relations=[
                    OKFRelationSchema(
                        source_identifier="Graph RAG",
                        target_identifier="knowledge-graph",
                        relation_type="depends_on",
                        description="Uses knowledge graph community summaries for retrieval.",
                    ),
                    OKFRelationSchema(
                        source_identifier="Graph RAG",
                        target_identifier="missing-concept",
                        relation_type="relates_to",
                        description="Should be dropped.",
                    ),
                    OKFRelationSchema(
                        source_identifier="Graph RAG",
                        target_identifier="graph-rag",
                        relation_type="relates_to",
                        description="Self loop should be dropped.",
                    ),
                ],
            ),
            OKFConceptSchema(
                identifier="knowledge-graph",
                title="Knowledge Graph",
                concept_type="entity",
                description="Structured graph of entities and relations.",
            ),
        ],
    )
    corpus = "Graph RAG uses knowledge graph community summaries for improved retrieval accuracy."
    report = validate_okf_bundle(bundle, source_corpus=corpus)

    assert report.is_valid is True
    assert len(report.bundle.concepts) == 2
    graph_rag = next(c for c in report.bundle.concepts if c.identifier == "graph-rag")
    assert len(graph_rag.relations) == 1
    assert graph_rag.relations[0].target_identifier == "knowledge-graph"
    assert report.relation_statuses[("graph-rag", "knowledge-graph", "depends_on")] == "validated"

