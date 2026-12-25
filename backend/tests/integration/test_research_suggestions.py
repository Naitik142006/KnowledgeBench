import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.auth import create_access_token, get_password_hash
from app.db.database import AsyncSessionLocal, init_db
from app.db.models.library import Collection, CollectionDocument, Document
from app.db.models.okf import OKFBundle, OKFConcept, OKFRelation
from app.db.models.user import User
from app.main import app
from app.services.connectors.base import SourceDocument


@pytest.fixture
def anyio_backend():
    return "asyncio"


def _fake_arxiv_doc(idx: int, title: str) -> SourceDocument:
    now = datetime.now(timezone.utc)
    return SourceDocument(
        source_id=f"arxiv:2612.{1000 + idx}",
        connector="arxiv",
        title=title,
        url=f"http://arxiv.org/abs/2612.{1000 + idx}",
        content="Abstract text.",
        snippet="Abstract text.",
        published_at=now,
        retrieved_at=now,
        content_hash=f"hash-{idx}",
        metadata={"authors": ["Alice Researcher"], "arxiv_id": f"2612.{1000 + idx}"},
    )


@pytest.mark.anyio
async def test_research_suggestions_privacy_library_and_trending():
    await init_db()
    async with AsyncSessionLocal() as db:
        user_a = User(
            email=f"sug_a_{uuid.uuid4().hex[:6]}@lab.edu",
            hashed_password=get_password_hash("Pass123!"),
        )
        user_b = User(
            email=f"sug_b_{uuid.uuid4().hex[:6]}@lab.edu",
            hashed_password=get_password_hash("Pass123!"),
        )
        db.add_all([user_a, user_b])
        await db.flush()

        col_a = Collection(user_id=user_a.id, name="User A Col")
        db.add(col_a)
        await db.flush()

        doc_a = Document(
            owner_id=user_a.id,
            title="Adaptive Sparse Attention",
            source_type="upload",
            content_hash=uuid.uuid4().hex,
            processing_status="ready",
            chunk_count=2,
        )
        doc_b = Document(
            owner_id=user_b.id,
            title="Top Secret Private Manuscript",
            source_type="upload",
            content_hash=uuid.uuid4().hex,
            processing_status="ready",
            chunk_count=1,
        )
        db.add_all([doc_a, doc_b])
        await db.flush()

        db.add(CollectionDocument(collection_id=col_a.id, document_id=doc_a.id))
        bundle = OKFBundle(name="Sug Bundle", summary="Test")
        db.add(bundle)
        await db.flush()

        c1 = OKFConcept(
            document_id=doc_a.id,
            bundle_id=bundle.id,
            identifier="sparse-attn",
            title="Sparse Attention",
            concept_type="mechanism",
            description="Efficient attention variant",
        )
        c2 = OKFConcept(
            document_id=doc_a.id,
            bundle_id=bundle.id,
            identifier="long-ctx",
            title="Long Context Scaling",
            concept_type="method",
            description="Handling long sequences",
        )
        cb = OKFConcept(
            document_id=doc_b.id,
            bundle_id=bundle.id,
            identifier="secret-topic",
            title="Secret Topic XYZ",
            concept_type="entity",
            description="Must never leak",
        )
        db.add_all([c1, c2, cb])
        await db.flush()

        db.add(
            OKFRelation(
                bundle_id=bundle.id,
                source_concept_id=c1.id,
                target_concept_id=c2.id,
                source_identifier="sparse-attn",
                target_identifier="long-ctx",
                relation_type="improves",
                validation_status="validated",
            )
        )
        await db.commit()

    fake_recent = [
        _fake_arxiv_doc(1, "Flash Reasoning Models at Scale"),
        _fake_arxiv_doc(2, "Grounded Tool Use in Long-Horizon Agents"),
        _fake_arxiv_doc(3, "Spectral Retrieval for Scientific Corpora"),
        _fake_arxiv_doc(4, "Verifiable Synthesis Without Hallucinated Citations"),
    ]

    token_a = create_access_token({"sub": str(user_a.id)})
    token_b = create_access_token({"sub": str(user_b.id)})

    with patch(
        "app.api.research.ArxivConnector.fetch_recent",
        new=AsyncMock(return_value=fake_recent),
    ):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            # 1. Guest gets ONLY public trending arXiv suggestions (never private data)
            guest_resp = await client.get("/api/research/suggestions")
            assert guest_resp.status_code == 200
            guest_data = guest_resp.json()
            assert guest_data["mode"] == "trending"
            assert guest_data["has_library_suggestions"] is False
            assert len(guest_data["items"]) == 4
            assert all(it["source"] == "trending_arxiv" for it in guest_data["items"])
            joined_guest = " ".join(it["question"] for it in guest_data["items"])
            assert "Secret" not in joined_guest
            assert "Sparse Attention" not in joined_guest

            # 2. User A defaults to library suggestions strictly from User A's docs/concepts
            a_resp = await client.get(
                "/api/research/suggestions",
                headers={"Authorization": f"Bearer {token_a}"},
            )
            assert a_resp.status_code == 200
            a_data = a_resp.json()
            assert a_data["mode"] == "library"
            assert a_data["has_library_suggestions"] is True
            assert len(a_data["items"]) == 4
            assert all(it["source"] == "library" for it in a_data["items"])
            joined_a = " ".join(it["question"] for it in a_data["items"])
            assert "Sparse Attention" in joined_a or "Adaptive Sparse Attention" in joined_a
            assert "Secret" not in joined_a
            assert "Top Secret" not in joined_a

            # 3. User A explicitly requesting trending mode gets arXiv trending
            trend_resp = await client.get(
                "/api/research/suggestions?mode=trending&refresh=true",
                headers={"Authorization": f"Bearer {token_a}"},
            )
            assert trend_resp.status_code == 200
            t_data = trend_resp.json()
            assert t_data["mode"] == "trending"
            assert t_data["has_library_suggestions"] is True
            assert len(t_data["items"]) == 4

            # 4. User A cannot probe User A/B unauthorized collection_id
            col_b_id = str(uuid.uuid4())
            unauth_col = await client.get(
                f"/api/research/suggestions?collection_id={col_b_id}",
                headers={"Authorization": f"Bearer {token_a}"},
            )
            assert unauth_col.status_code == 404

            # 5. User B only sees User B's own library suggestions
            b_resp = await client.get(
                "/api/research/suggestions",
                headers={"Authorization": f"Bearer {token_b}"},
            )
            assert b_resp.status_code == 200
            b_data = b_resp.json()
            assert b_data["mode"] == "library"
            joined_b = " ".join(it["question"] for it in b_data["items"])
            assert "Secret Topic XYZ" in joined_b or "Top Secret Private Manuscript" in joined_b
            assert "Sparse Attention" not in joined_b

    # 6. If arXiv is unreachable, API honestly reports mode="unavailable" with empty items
    with patch(
        "app.api.research.ArxivConnector.fetch_recent",
        new=AsyncMock(return_value=[]),
    ):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            down_resp = await client.get("/api/research/suggestions?mode=trending")
            assert down_resp.status_code == 200
            assert down_resp.json()["mode"] == "unavailable"
            assert down_resp.json()["items"] == []
