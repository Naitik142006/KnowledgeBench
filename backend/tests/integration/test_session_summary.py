import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

from app.core.auth import create_access_token, get_password_hash
from app.db.database import AsyncSessionLocal
from app.db.models.research import ResearchMessage, ResearchSession
from app.db.models.user import User
from app.main import app
from app.services.research.service import execute_unified_research, maybe_update_session_summary


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.anyio
async def test_rolling_session_summary_lifecycle_and_isolation():
    async with AsyncSessionLocal() as db:
        user_a = User(
            email=f"sum_a_{uuid.uuid4().hex[:6]}@lab.edu",
            hashed_password=get_password_hash("Pass123!"),
        )
        user_b = User(
            email=f"sum_b_{uuid.uuid4().hex[:6]}@lab.edu",
            hashed_password=get_password_hash("Pass123!"),
        )
        db.add_all([user_a, user_b])
        await db.flush()

        session = ResearchSession(user_id=user_a.id, title="Long Research Thread")
        db.add(session)
        await db.flush()

        # 6 messages (within recent window): summary must NOT trigger
        for i in range(3):
            db.add(ResearchMessage(session_id=session.id, role="user", content=f"Q{i+1}: Tell me about method {i+1}."))
            db.add(ResearchMessage(session_id=session.id, role="assistant", content=f"A{i+1}: Details about method {i+1}."))
        await db.commit()

        with patch("app.services.research.service.run_chat_completion_with_fallback") as mock_llm:
            res_short = await maybe_update_session_summary(session.id, db)
            assert res_short is None
            assert not mock_llm.called

        # Add 4 more messages (total 10 => 4 older messages fall outside the 6-message window)
        for i in range(3, 5):
            db.add(ResearchMessage(session_id=session.id, role="user", content=f"Q{i+1}: Discuss constraint {i+1}."))
            db.add(ResearchMessage(session_id=session.id, role="assistant", content=f"A{i+1}: Constraint {i+1} analysis."))
        await db.commit()

        fake_summary_resp = (
            SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="- Explored methods 1 and 2.\n- Key focus on method trade-offs."))]),
            SimpleNamespace(model="openai/gpt-oss-20b"),
        )
        with patch(
            "app.services.research.service.run_chat_completion_with_fallback",
            new=AsyncMock(return_value=fake_summary_resp),
        ) as mock_llm:
            summary = await maybe_update_session_summary(session.id, db)
            assert mock_llm.called
            assert "Explored methods 1 and 2" in (summary or "")

        await db.refresh(session)
        assert session.summary_message_count == 4

        # Next research turn injects <earlier_conversation_summary> into LLM messages
        captured_messages = []

        async def _fake_router(**kwargs):
            if kwargs["purpose"] == "chat":
                captured_messages.extend(kwargs["messages"])
                return (
                    SimpleNamespace(
                        choices=[SimpleNamespace(message=SimpleNamespace(content="Here is the follow-up grounded answer."))],
                        usage=SimpleNamespace(total_tokens=40),
                    ),
                    SimpleNamespace(model="qwen/qwen3.8-27b", name="chat_primary"),
                )
            raise RuntimeError("429 simulated summary failure")

        with patch("app.services.research.service.embed_query", new=AsyncMock(return_value=[0.0] * 384)), \
             patch("app.services.research.service.run_chat_completion_with_fallback", side_effect=_fake_router):
            turn_resp = await execute_unified_research(
                question="Connect back to method 1",
                user_id=user_a.id,
                collection_id=None,
                session_id=session.id,
                enable_web_discovery=False,
                db=db,
            )
            assert turn_resp["conversation_summary"] is not None
            assert "Explored methods 1 and 2" in turn_resp["conversation_summary"]

        sys_joined = " ".join(m["content"] for m in captured_messages if m["role"] == "system")
        assert "<earlier_conversation_summary>" in sys_joined
        assert "Explored methods 1 and 2" in sys_joined
        # Only last 6 prior messages + current user prompt should be present
        non_sys = [m for m in captured_messages if m["role"] != "system"]
        assert len(non_sys) == 7

        session_id_str = str(session.id)
        tok_a = create_access_token({"sub": str(user_a.id)})
        tok_b = create_access_token({"sub": str(user_b.id)})

    # Verify API exposure and tenant isolation
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        r_list = await client.get("/api/research/sessions", headers={"Authorization": f"Bearer {tok_a}"})
        assert r_list.status_code == 200
        match = next(s for s in r_list.json() if s["id"] == session_id_str)
        assert match["has_summary"] is True

        r_detail = await client.get(f"/api/research/sessions/{session_id_str}", headers={"Authorization": f"Bearer {tok_a}"})
        assert r_detail.status_code == 200
        assert "Explored methods 1 and 2" in r_detail.json()["conversation_summary"]

        r_other = await client.get(f"/api/research/sessions/{session_id_str}", headers={"Authorization": f"Bearer {tok_b}"})
        assert r_other.status_code == 404
