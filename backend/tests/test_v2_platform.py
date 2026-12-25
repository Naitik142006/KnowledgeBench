import os
import uuid
from contextlib import nullcontext
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app


@pytest.fixture
def anyio_backend():
    return "asyncio"


def _fake_vec(dim: int = 384) -> list[float]:
    v = [0.0] * dim
    v[0] = 1.0
    return v


@pytest.mark.anyio
async def test_v2_end_to_end_platform_workflow():
    """Full end-to-end API workflow. Uses deterministic mocked embeddings/LLM by default
    so pytest runs reliably offline; set LIVE_E2E=1 to exercise live FastEmbed & Groq.
    """
    live = os.getenv("LIVE_E2E") == "1"

    embed_texts_ctx = nullcontext() if live else patch(
        "app.services.ingestion.pipeline.embed_texts",
        new=AsyncMock(side_effect=lambda texts: [_fake_vec() for _ in texts]),
    )
    embed_query_ctx = nullcontext() if live else patch(
        "app.services.research.service.embed_query",
        new=AsyncMock(return_value=_fake_vec()),
    )
    okf_ctx = nullcontext() if live else patch(
        "app.services.ingestion.pipeline.extract_okf_bundle",
        new=AsyncMock(side_effect=RuntimeError("mocked offline okf")),
    )
    llm_ctx = nullcontext() if live else patch(
        "app.services.research.service.openai.AsyncOpenAI",
    )

    with embed_texts_ctx, embed_query_ctx, okf_ctx, llm_ctx as mock_openai:
        if not live:
            mock_openai.return_value.chat.completions.create = AsyncMock(
                return_value=SimpleNamespace(
                    choices=[SimpleNamespace(message=SimpleNamespace(
                        content="Graph RAG combines knowledge graphs with community summaries [1]."
                    ))],
                    usage=SimpleNamespace(total_tokens=42),
                )
            )

        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Health Check
            h_resp = await client.get("/api/health")
            assert h_resp.status_code == 200
            assert h_resp.json()["status"] == "ok"

            # 2. Register User
            unique_email = f"researcher_{uuid.uuid4().hex[:6]}@lab.edu"
            reg_resp = await client.post("/api/auth/register", json={
                "email": unique_email,
                "password": "StrongPassword123!",
                "workspace_name": "AI Research Lab",
            })
            assert reg_resp.status_code == 200
            headers = {"Authorization": f"Bearer {reg_resp.json()['access_token']}"}

            # 3. Create Collection
            col_resp = await client.post("/api/collections", json={
                "name": "Graph RAG Literature",
                "description": "Research on graph-enhanced retrieval augmented generation",
            }, headers=headers)
            assert col_resp.status_code == 201
            collection_id = col_resp.json()["id"]

            cols_list = await client.get("/api/collections", headers=headers)
            assert cols_list.status_code == 200
            assert len(cols_list.json()) >= 1

            # 4. Upload Document
            sample_paper_content = (
                "From Local to Global: A Graph RAG Approach to Query-Focused Summarization.\n"
                "Authors: Darren Edge, Ha Trinh, Newman Cheng.\n\n"
                "Abstract: While Retrieval-Augmented Generation (RAG) is effective for question answering, "
                "it struggles on global questions that require synthesizing information across an entire corpus. "
                "We propose Graph RAG, which combines knowledge graph construction with community detection algorithms "
                "to build hierarchical summaries."
            )
            upload_resp = await client.post(
                "/api/documents/upload",
                files={"file": ("graph_rag_paper.txt", sample_paper_content.encode("utf-8"), "text/plain")},
                data={"collection_id": collection_id, "title": "From Local to Global: A Graph RAG Approach"},
                headers=headers,
            )
            assert upload_resp.status_code == 202
            doc_id = upload_resp.json()["id"]

            # 5. List Documents
            docs_resp = await client.get("/api/documents", headers=headers)
            assert docs_resp.status_code == 200
            assert any(d["id"] == doc_id for d in docs_resp.json())

            # 6. Ask Unified Research Question
            ask_resp = await client.post("/api/research/ask", json={
                "question": "What is Graph RAG and how does it compare to standard vector baseline RAG?",
                "collection_id": collection_id,
                "enable_web_discovery": False,
            }, headers=headers)
            assert ask_resp.status_code == 200
            answer_data = ask_resp.json()
            assert "answer" in answer_data
            assert "session_id" in answer_data
            assert "citations" in answer_data
            assert "knowledge_enrichment" in answer_data
            assert "diagnostics" in answer_data
            assert "retrieval_mode" in answer_data["diagnostics"]
            session_id = answer_data["session_id"]

            # 7. Sessions & History
            sessions_resp = await client.get("/api/research/sessions", headers=headers)
            assert sessions_resp.status_code == 200
            assert len(sessions_resp.json()) >= 1

            session_detail_resp = await client.get(f"/api/research/sessions/{session_id}", headers=headers)
            assert session_detail_resp.status_code == 200
            assert len(session_detail_resp.json()["messages"]) >= 2

            # 8. Evaluation records API (honest NULL quality scores)
            ev_resp = await client.get("/api/evaluation/records", headers=headers)
            assert ev_resp.status_code == 200
            ev_rows = ev_resp.json()
            assert len(ev_rows) >= 1
            assert ev_rows[0]["factual_score"] is None

            # 9. Knowledge Graph API
            graph_resp = await client.get("/api/knowledge/graph", headers=headers)
            assert graph_resp.status_code == 200
            assert "nodes" in graph_resp.json()
            assert "edges" in graph_resp.json()
