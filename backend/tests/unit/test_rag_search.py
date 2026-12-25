import uuid
from types import SimpleNamespace
from app.services.rag.search import (
    RankedChunk,
    cosine_similarity,
    rrf_fuse,
    rerank_and_deduplicate,
)


def test_cosine_similarity_basic():
    assert abs(cosine_similarity([1.0, 0.0], [1.0, 0.0]) - 1.0) < 1e-6
    assert abs(cosine_similarity([1.0, 0.0], [0.0, 1.0]) - 0.0) < 1e-6
    assert cosine_similarity([], [1.0]) == 0.0
    assert cosine_similarity([0.0, 0.0], [1.0, 1.0]) == 0.0


def test_rrf_fuse_boosts_items_in_both_lists():
    a, b, c = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    scores = rrf_fuse(vector_ranked=[a, b], keyword_ranked=[b, c], k=60)
    # b appears in both rankings so it must beat a (only vector) and c (only keyword)
    assert scores[b] > scores[a]
    assert scores[b] > scores[c]


def test_rerank_and_deduplicate_removes_near_duplicates():
    c1 = SimpleNamespace(id=uuid.uuid4(), content="Graph RAG uses knowledge graph community summaries for global query answering.")
    c2 = SimpleNamespace(id=uuid.uuid4(), content="Graph RAG uses knowledge graph community summaries for global query answering!")
    c3 = SimpleNamespace(id=uuid.uuid4(), content="Transformers rely on multi-head scaled dot-product self-attention mechanisms.")

    candidates = [
        RankedChunk(chunk=c1, vector_score=0.85, keyword_score=0.90, rrf_score=0.032),
        RankedChunk(chunk=c2, vector_score=0.84, keyword_score=0.88, rrf_score=0.031),
        RankedChunk(chunk=c3, vector_score=0.55, keyword_score=0.10, rrf_score=0.015),
    ]
    selected = rerank_and_deduplicate("Graph RAG community summaries", candidates, top_k=5)
    selected_ids = [rc.chunk.id for rc in selected]
    assert c1.id in selected_ids
    assert c2.id not in selected_ids  # near-duplicate dropped
    assert c3.id in selected_ids
