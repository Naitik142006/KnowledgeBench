import pytest
from app.schemas.okf import OKFConceptSchema, OKFRelationSchema, OKFBundleExtractionResult
from app.services.okf.extractor import generate_concept_markdown

def test_generate_concept_markdown():
    concept = OKFConceptSchema(
        identifier="quantum-teleportation",
        title="Quantum Teleportation",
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
    assert 'title: "Quantum Teleportation"' in md
    assert 'type: "mechanism"' in md
    assert "confidence: 0.94" in md
    assert '# Quantum Teleportation' in md
    assert "## Key Facts" in md
    assert "## Known Limitations & Challenges" in md
    assert "Cannot transfer faster than light speed." in md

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
