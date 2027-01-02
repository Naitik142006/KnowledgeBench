"""Unit tests covering the three root-cause OKF/retrieval improvements:
1. Cross-document concept linking (linker.py)
2. Chunk-level provenance resolution & strict enrichment traceability (provenance.py + enrichment.py)
3. Relevance-gated per-document diversity reranking (search.py)
"""
import uuid
import pytest

from app.db.database import AsyncSessionLocal, init_db
from app.db.models.library import Document, DocumentChunk
from app.db.models.okf import OKFConcept, OKFRelation
from app.db.models.user import User
from app.services.okf.linker import classify_cross_doc_link, link_cross_document_concepts
from app.services.okf.provenance import resolve_chunk_provenance
from app.services.okf.enrichment import enrich_with_okf
from app.services.rag.search import RankedChunk, rerank_and_deduplicate


@pytest.fixture
def anyio_backend():
    return "asyncio"


def _make_concept(doc_id, ident, title, ctype="mechanism", emb=None):
    return OKFConcept(
        id=uuid.uuid4(),
        document_id=doc_id,
        identifier=ident,
        title=title,
        concept_type=ctype,
        description=f"Definition of {title}.",
        key_facts=[],
        limitations=[],
        provenance_sources=[],
        source_chunk_ids=[],
        embedding=emb,
    )


def test_cross_doc_linker_matches_equivalent_concepts_and_rejects_unrelated():
    d1, d2 = uuid.uuid4(), uuid.uuid4()
    same_a = _make_concept(d1, "retrieval-augmented-generation", "Retrieval-Augmented Generation", emb=[1.0, 0.0, 0.0])
    same_b = _make_concept(d2, "retrieval-augmented-generations", "Retrieval-Augmented Generations", emb=[0.99, 0.1, 0.0])
    rel_type, weight, ev = classify_cross_doc_link(same_a, same_b)
    assert rel_type == "same_as"
    assert weight >= 0.92
    assert "[cross-doc-link]" in ev
    assert str(d1) in ev and str(d2) in ev

    # Same document must NEVER be linked by cross-doc linker
    same_doc = _make_concept(d1, "retrieval-augmented-generation", "Retrieval-Augmented Generation", emb=[1.0, 0.0, 0.0])
    assert classify_cross_doc_link(same_a, same_doc)[0] is None

    # Unrelated ML concepts sharing generic wording must NOT be merged
    unrel_a = _make_concept(d1, "particle-filter-model", "Particle Filter Model", emb=[0.6, 0.8, 0.0])
    unrel_b = _make_concept(d2, "verifiable-credential-model", "Verifiable Credential Model", emb=[0.5, 0.5, 0.7])
    assert classify_cross_doc_link(unrel_a, unrel_b)[0] is None


def test_chunk_provenance_resolution_returns_grounded_ids_only():
    d1 = uuid.uuid4()
    c_hit = DocumentChunk(
        id=uuid.uuid4(), document_id=d1, chunk_index=0, page_number=1, token_count=30,
        content="Differential retention reports invariant retention and revision latency separately for world models.",
        embedding=[0.95, 0.05, 0.0],
    )
    c_miss = DocumentChunk(
        id=uuid.uuid4(), document_id=d1, chunk_index=1, page_number=2, token_count=25,
        content="BCovrin ledger built on Hyperledger Indy anchors decentralized identifiers for agents.",
        embedding=[0.0, 0.0, 1.0],
    )
    ids = resolve_chunk_provenance(
        query_text="differential retention invariant retention revision latency world models",
        doc_chunks=[c_hit, c_miss],
        query_embedding=[1.0, 0.0, 0.0],
        max_chunks=3,
        min_score=0.32,
    )
    assert ids == [str(c_hit.id)]

    # Completely unrelated query must NOT fabricate provenance chunks
    empty = resolve_chunk_provenance(
        query_text="quantum error correction surface code qubits",
        doc_chunks=[c_hit, c_miss],
        query_embedding=[0.0, 1.0, 0.0],
        max_chunks=3,
        min_score=0.32,
    )
    assert empty == []


def test_per_document_diversity_reranking_balances_competitive_papers():
    d1, d2 = uuid.uuid4(), uuid.uuid4()
    q = "compare world model retention and dreaming particle filter"
    # Paper 1 has 4 slightly higher-scoring chunks; Paper 2 has 2 strong competitive chunks
    cands = [
        RankedChunk(
            chunk=DocumentChunk(id=uuid.uuid4(), document_id=d1, chunk_index=0, content="alpha beta world model retention one"),
            vector_score=0.82, keyword_score=0.50, rrf_score=0.032,
        ),
        RankedChunk(
            chunk=DocumentChunk(id=uuid.uuid4(), document_id=d1, chunk_index=1, content="gamma delta world model retention two"),
            vector_score=0.81, keyword_score=0.49, rrf_score=0.031,
        ),
        RankedChunk(
            chunk=DocumentChunk(id=uuid.uuid4(), document_id=d1, chunk_index=2, content="epsilon zeta world model retention three"),
            vector_score=0.80, keyword_score=0.48, rrf_score=0.030,
        ),
        RankedChunk(
            chunk=DocumentChunk(id=uuid.uuid4(), document_id=d1, chunk_index=3, content="theta iota world model retention four"),
            vector_score=0.79, keyword_score=0.47, rrf_score=0.029,
        ),
        RankedChunk(
            chunk=DocumentChunk(id=uuid.uuid4(), document_id=d2, chunk_index=0, content="kappa lambda dreaming particle filter one"),
            vector_score=0.77, keyword_score=0.45, rrf_score=0.028,
        ),
        RankedChunk(
            chunk=DocumentChunk(id=uuid.uuid4(), document_id=d2, chunk_index=1, content="mu nu dreaming particle filter two"),
            vector_score=0.76, keyword_score=0.44, rrf_score=0.027,
        ),
    ]

    # Without diversity: all 4 from d1 + only 1 from d2
    no_div = rerank_and_deduplicate(q, cands, top_k=5, max_chunks_per_doc=0, doc_diversity_penalty=0.0)
    assert sum(1 for r in no_div if r.chunk.document_id == d1) == 4

    # With diversity (cap=3, penalty=0.08): d2 gets 2 slots and d1 gets 3 slots
    with_div = rerank_and_deduplicate(
        q, cands, top_k=5, max_chunks_per_doc=3, doc_diversity_penalty=0.08, diversity_min_score_ratio=0.72
    )
    assert sum(1 for r in with_div if r.chunk.document_id == d1) == 3
    assert sum(1 for r in with_div if r.chunk.document_id == d2) == 2


def test_per_document_diversity_backfills_single_paper_when_needed():
    d1 = uuid.uuid4()
    vocab = [
        "alpha beta gamma delta epsilon zeta",
        "eta theta iota kappa lambda mu",
        "nu xi omicron pi rho sigma",
        "tau upsilon phi chi psi omega",
        "quartz basalt granite marble obsidian",
    ]
    cands = [
        RankedChunk(
            chunk=DocumentChunk(id=uuid.uuid4(), document_id=d1, chunk_index=i, content=f"unique topic {vocab[i]}"),
            vector_score=0.80 - i * 0.01, keyword_score=0.40, rrf_score=0.03 - i * 0.001,
        )
        for i in range(5)
    ]
    out = rerank_and_deduplicate("unique topic", cands, top_k=5, max_chunks_per_doc=2, doc_diversity_penalty=0.08)
    assert len(out) == 5  # Backfill guarantees full K even for single-document scope


@pytest.mark.anyio
async def test_enrichment_uses_strict_provenance_and_cross_doc_links():
    await init_db()
    async with AsyncSessionLocal() as db_session:
        user = User(email=f"okf-prov-{uuid.uuid4().hex[:8]}@example.com", hashed_password="x")
        db_session.add(user)
        await db_session.flush()

        d1 = Document(owner_id=user.id, title="Paper A", source_type="upload", content_hash=uuid.uuid4().hex, processing_status="ready")
        d2 = Document(owner_id=user.id, title="Paper B", source_type="upload", content_hash=uuid.uuid4().hex, processing_status="ready")
        db_session.add_all([d1, d2])
        await db_session.flush()

        ch_a = DocumentChunk(
            document_id=d1.id, chunk_index=0, page_number=1, token_count=20,
            content="Retrieval augmented generation links external knowledge passages.",
            embedding=[1.0, 0.0, 0.0],
        )
        ch_b_linked = DocumentChunk(
            document_id=d2.id, chunk_index=0, page_number=1, token_count=20,
            content="Knowledge graphs complement retrieval augmented generation for evolving beliefs.",
            embedding=[0.96, 0.28, 0.0],
        )
        ch_b_unlinked = DocumentChunk(
            document_id=d2.id, chunk_index=1, page_number=2, token_count=20,
            content="Unlinked filler chunk with high vector similarity only.",
            embedding=[0.99, 0.14, 0.0],  # HIGHER vector sim than ch_b_linked, but NOT linked via provenance!
        )
        db_session.add_all([ch_a, ch_b_linked, ch_b_unlinked])
        await db_session.flush()

        c_a = OKFConcept(
            document_id=d1.id, identifier="retrieval-augmented-generation",
            title="Retrieval-Augmented Generation", concept_type="architecture",
            description="Combines retrieval with generation.",
            source_chunk_ids=[str(ch_a.id)], embedding=[1.0, 0.0, 0.0],
        )
        c_b = OKFConcept(
            document_id=d2.id, identifier="retrieval-augmented-generation",
            title="Retrieval-Augmented Generation", concept_type="architecture",
            description="Uses external retrieval to ground LLMs.",
            source_chunk_ids=[str(ch_b_linked.id)], embedding=[0.98, 0.20, 0.0],
        )
        db_session.add_all([c_a, c_b])
        await db_session.commit()

        stats = await link_cross_document_concepts([d1.id, d2.id], db_session)
        assert stats["same_as_links"] == 1

        enr = await enrich_with_okf(
            question="retrieval augmented generation knowledge",
            query_vector=[1.0, 0.0, 0.0],
            allowed_doc_ids=[d1.id, d2.id],
            existing_chunk_ids={ch_a.id},
            db=db_session,
            use_chunk_provenance=True,
            min_expanded_chunk_score=0.65,
        )
        assert enr.is_enriched is True
        assert enr.cross_doc_relations_used == 1
        expanded_ids = [str(rc.chunk.id) for rc in enr.expanded_chunks]
        assert expanded_ids == [str(ch_b_linked.id)]
        # Unlinked chunk MUST NOT enter even though its cosine similarity is higher!
        assert str(ch_b_unlinked.id) not in expanded_ids
        assert enr.provenance_map[str(ch_b_linked.id)]["is_cross_document"] is True


def test_numpy_ndarray_embeddings_safe():
    """Guards against pgvector returning numpy.ndarray (which raises ValueError on bool(arr))."""
    np = pytest.importorskip("numpy")
    from app.services.rag.search import _parse_embedding, cosine_similarity

    a = np.array([1.0, 0.0, 0.0], dtype=np.float32)
    b = np.array([0.8, 0.6, 0.0], dtype=np.float32)
    empty = np.array([], dtype=np.float32)

    assert _parse_embedding(a) == [1.0, 0.0, 0.0]
    assert _parse_embedding(empty) == []
    assert abs(cosine_similarity(a, b) - 0.8) < 1e-5
    assert cosine_similarity(a, empty) == 0.0
    assert cosine_similarity(None, b) == 0.0

    ch = DocumentChunk(
        id=uuid.uuid4(),
        document_id=uuid.uuid4(),
        chunk_index=0,
        page_number=1,
        token_count=10,
        content="Retrieval augmented generation improves factual grounding.",
        embedding=a,
    )
    assert len(resolve_chunk_provenance("retrieval augmented generation", [ch], query_embedding=b)) == 1
    assert resolve_chunk_provenance("", [ch], query_embedding=empty) == []

