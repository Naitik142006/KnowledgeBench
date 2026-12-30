import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
import pytest
from sqlalchemy import select

from app.core.auth import get_password_hash
from app.db.database import AsyncSessionLocal, init_db
from app.db.models.library import Collection, Document, DocumentChunk
from app.db.models.okf import OKFBundle, OKFConcept, OKFRelation
from app.db.models.research import EvaluationRecord, ResearchMessage
from app.db.models.user import User
from app.services.okf.enrichment import enrich_with_okf
from app.services.evaluation.benchmark import BenchmarkCase, compare_rag_vs_okf
from app.services.research.service import execute_unified_research


@pytest.fixture
def anyio_backend():
    return "asyncio"


def _unit_vec(index: int, dims: int = 8) -> list[float]:
    v = [0.0] * dims
    v[index] = 1.0
    return v


@pytest.mark.anyio
async def test_okf_enrichment_cross_paper_fallback_and_research_honesty():
    await init_db()
    async with AsyncSessionLocal() as db:
        user_a = User(email=f"okf_a_{uuid.uuid4().hex[:6]}@lab.edu", hashed_password=get_password_hash("Pass123!"))
        user_b = User(email=f"okf_b_{uuid.uuid4().hex[:6]}@lab.edu", hashed_password=get_password_hash("Pass123!"))
        db.add_all([user_a, user_b])
        await db.flush()

        # Paper 1 (User A): Graph RAG architecture
        doc1 = Document(owner_id=user_a.id, title="Graph RAG Paper", source_type="upload", content_hash=uuid.uuid4().hex, processing_status="ready", chunk_count=1)
        # Paper 2 (User A): Community Detection (connected via OKF relation, weaker direct query match)
        doc2 = Document(owner_id=user_a.id, title="Leiden Community Paper", source_type="upload", content_hash=uuid.uuid4().hex, processing_status="ready", chunk_count=1)
        # Paper 3 (User B): Private paper that must NEVER leak into User A's enrichment
        doc_b = Document(owner_id=user_b.id, title="Private User B Paper", source_type="upload", content_hash=uuid.uuid4().hex, processing_status="ready", chunk_count=1)
        db.add_all([doc1, doc2, doc_b])
        await db.flush()

        c1 = DocumentChunk(document_id=doc1.id, chunk_index=0, content="Graph RAG constructs knowledge graphs for global QA.", page_number=1, embedding=_unit_vec(0))
        c2 = DocumentChunk(document_id=doc2.id, chunk_index=0, content="Leiden clustering partitions graphs into hierarchical communities.", page_number=3, embedding=[0.7, 0.7, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0])
        cb = DocumentChunk(document_id=doc_b.id, chunk_index=0, content="Secret User B research data.", page_number=1, embedding=_unit_vec(0))
        db.add_all([c1, c2, cb])
        await db.flush()

        bundle = OKFBundle(name="Test Bundle", summary="Test")
        db.add(bundle)
        await db.flush()

        k1 = OKFConcept(document_id=doc1.id, bundle_id=bundle.id, identifier="graph-rag", title="Graph RAG", concept_type="architecture", description="Graph enhanced RAG", source_chunk_ids=[str(c1.id)], embedding=_unit_vec(0))
        k2 = OKFConcept(document_id=doc2.id, bundle_id=bundle.id, identifier="leiden-clustering", title="Leiden Clustering", concept_type="mechanism", description="Community detection algorithm", source_chunk_ids=[str(c2.id)], embedding=_unit_vec(1))
        kb = OKFConcept(document_id=doc_b.id, bundle_id=bundle.id, identifier="secret-b", title="Secret Concept", concept_type="entity", description="Private", source_chunk_ids=[str(cb.id)], embedding=_unit_vec(0))
        db.add_all([k1, k2, kb])
        await db.flush()

        db.add(OKFRelation(
            bundle_id=bundle.id,
            source_concept_id=k1.id,
            target_concept_id=k2.id,
            source_identifier="graph-rag",
            target_identifier="leiden-clustering",
            source_document_id=doc1.id,
            target_document_id=doc2.id,
            evidence_chunk_ids=[str(c1.id), str(c2.id)],
            relation_type="depends_on",
            description="Graph RAG depends on Leiden clustering for communities.",
            validation_status="validated",
        ))
        # Cross-user poisoned relation attempt
        db.add(OKFRelation(
            bundle_id=bundle.id,
            source_concept_id=k1.id,
            target_concept_id=kb.id,
            source_identifier="graph-rag",
            target_identifier="secret-b",
            relation_type="relates_to",
            description="Should never leak.",
            validation_status="validated",
        ))
        await db.commit()

        # 1. Semantic match triggers OKF enrichment & pulls 1-hop chunk from doc2 (NOT User B's doc!)
        enriched = await enrich_with_okf(
            question="How does graph enhanced retrieval work?",
            query_vector=_unit_vec(0),
            allowed_doc_ids=[doc1.id, doc2.id],
            existing_chunk_ids={c1.id},
            db=db,
        )
        assert enriched.is_enriched is True
        assert len(enriched.relations) == 1
        assert enriched.relations[0]["target"] == "leiden-clustering"
        assert all(r["target"] != "secret-b" for r in enriched.relations)
        assert any(rc.chunk.id == c2.id for rc in enriched.expanded_chunks)

        # 2. Orthogonal query with no matching concept gracefully falls back to Standard RAG
        fallback = await enrich_with_okf(
            question="Unrelated quantum chemistry topic",
            query_vector=_unit_vec(5),
            allowed_doc_ids=[doc1.id, doc2.id],
            existing_chunk_ids={c1.id},
            db=db,
        )
        assert fallback.is_enriched is False
        assert fallback.relations == []
        assert fallback.expanded_chunks == []

        # 3. Real A/B retrieval benchmark returns honest numbers
        with patch("app.services.evaluation.benchmark.embed_query", new=AsyncMock(return_value=_unit_vec(0))):
            bench = await compare_rag_vs_okf(
                cases=[BenchmarkCase(question="How does Graph RAG work?", relevant_document_ids=[str(doc1.id), str(doc2.id)])],
                user_id=user_a.id,
                db=db,
                k=1,
            )
            assert bench["cases_evaluated"] == 1
            assert bench["enriched_cases"] == 1
            assert bench["rag_plus_okf_summary"]["avg_recall_at_k"] >= bench["standard_rag_summary"]["avg_recall_at_k"]

        # 4. execute_unified_research: parses [1, 2], filters hallucinated [99], stores NULL quality metrics, supports multi-turn!
        fake_completion = SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content="Graph RAG uses knowledge graphs and Leiden clustering [1, 2]. Fake ref [99]."))],
            usage=SimpleNamespace(total_tokens=120),
        )
        mock_create = AsyncMock(return_value=fake_completion)

        with patch("app.services.research.service.embed_query", new=AsyncMock(return_value=_unit_vec(0))), \
             patch("app.services.research.service.openai.AsyncOpenAI") as mock_openai:
            mock_openai.return_value.chat.completions.create = mock_create

            r1 = await execute_unified_research(
                question="Explain Graph RAG and clustering",
                user_id=user_a.id,
                collection_id=None,
                session_id=None,
                enable_web_discovery=False,
                db=db,
            )
            cited_nums = [c["number"] for c in r1["citations"]]
            assert 1 in cited_nums
            assert 2 in cited_nums  # multi-citation [1, 2] parsed!
            assert 99 not in cited_nums  # hallucinated citation rejected!

            # Verify EvaluationRecord leaves unmeasured quality metrics NULL
            ev = (await db.execute(select(EvaluationRecord).where(EvaluationRecord.session_id == r1["session_id"]))).scalar_one()
            assert ev.factual_score is None
            assert ev.completeness_score is None
            assert ev.citation_precision is None
            assert ev.hallucination_rate is None
            assert ev.okf_enriched is True

            # Follow-up turn keeps session and appends messages (4 total: U1, A1, U2, A2)
            r2 = await execute_unified_research(
                question="Follow-up on clustering",
                user_id=user_a.id,
                collection_id=None,
                session_id=r1["session_id"],
                enable_web_discovery=False,
                db=db,
            )
            assert r2["session_id"] == r1["session_id"]
            msgs = (await db.execute(select(ResearchMessage).where(ResearchMessage.session_id == r1["session_id"]))).scalars().all()
            assert len(msgs) == 4

        # 5. Insufficient evidence (User B with empty collection) does not crash
        empty_col = Collection(user_id=user_b.id, name="Empty Col")
        db.add(empty_col)
        await db.commit()
        with patch("app.services.research.service.embed_query", new=AsyncMock(return_value=_unit_vec(0))), \
             patch("app.services.research.service.openai.AsyncOpenAI") as mock_openai:
            mock_openai.return_value.chat.completions.create = AsyncMock(
                return_value=SimpleNamespace(
                    choices=[SimpleNamespace(message=SimpleNamespace(content="Insufficient evidence in this collection to answer [1]."))],
                    usage=SimpleNamespace(total_tokens=20),
                )
            )
            r_empty = await execute_unified_research(
                question="Anything in here?",
                user_id=user_b.id,
                collection_id=empty_col.id,
                session_id=None,
                enable_web_discovery=False,
                db=db,
            )
            assert r_empty["citations"] == []
            assert "[1]" not in r_empty["answer"]  # phantom citation stripped!
            assert r_empty["knowledge_enrichment"]["is_enriched"] is False
            assert r_empty["diagnostics"]["chunks_retrieved"] == 0

        # 6. Provider 429 error must return sanitized HTTP 429, NEVER leak org/billing URL, and NEVER save to history
        from fastapi import HTTPException
        from app.db.models.research import ResearchSession
        before_sessions = len((await db.execute(select(ResearchSession).where(ResearchSession.user_id == user_b.id))).scalars().all())
        with patch("app.services.research.service.embed_query", new=AsyncMock(return_value=_unit_vec(0))), \
             patch("app.services.research.service.openai.AsyncOpenAI") as mock_openai:
            mock_openai.return_value.chat.completions.create = AsyncMock(
                side_effect=RuntimeError("Error code: 429 rate_limit_exceeded org_secret_123 https://console.groq.com/settings/billing")
            )
            with pytest.raises(HTTPException) as exc_info:
                await execute_unified_research(
                    question="Trigger 429",
                    user_id=user_b.id,
                    collection_id=empty_col.id,
                    session_id=None,
                    enable_web_discovery=False,
                    db=db,
                )
            assert exc_info.value.status_code == 429
            assert "org_secret_123" not in exc_info.value.detail
            assert "console.groq.com" not in exc_info.value.detail
        after_sessions = len((await db.execute(select(ResearchSession).where(ResearchSession.user_id == user_b.id))).scalars().all())
        assert after_sessions == before_sessions
