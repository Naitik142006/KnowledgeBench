from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
import pytest

from app.services.llm import OPENAI_DEFAULT_BASE_URL, resolve_llm_targets, run_chat_completion_with_fallback


@pytest.fixture
def anyio_backend():
    return "asyncio"


def test_okf_model_splits_from_chat_model_and_adds_fallback():
    with patch("app.services.llm.settings") as mock_s:
        mock_s.llm_api_key = ""
        mock_s.llm_base_url = ""
        mock_s.groq_api_key = "gsk_test"
        mock_s.groq_base_url = "https://api.groq.com/openai/v1"
        mock_s.llm_model = "qwen/qwen3.8-27b"
        mock_s.okf_model = "llama-3.1-8b-instant"
        mock_s.fallback_llm_api_key = ""
        mock_s.fallback_llm_base_url = ""
        mock_s.fallback_llm_model = "llama-3.3-70b-versatile"
        mock_s.openai_api_key = ""
        mock_s.openai_llm_model = "gpt-4o-mini"

        chat_targets = resolve_llm_targets("chat")
        okf_targets = resolve_llm_targets("okf")

        assert [t.model for t in chat_targets] == ["qwen/qwen3.8-27b", "llama-3.3-70b-versatile"]
        assert [t.model for t in okf_targets] == [
            "llama-3.1-8b-instant",
            "llama-3.3-70b-versatile",
            "qwen/qwen3.8-27b",
        ]


def test_openai_only_uses_openai_base_url():
    with patch("app.services.llm.settings") as mock_s:
        mock_s.llm_api_key = ""
        mock_s.llm_base_url = ""
        mock_s.groq_api_key = ""
        mock_s.groq_base_url = "https://api.groq.com/openai/v1"
        mock_s.llm_model = "qwen/qwen3.8-27b"
        mock_s.okf_model = ""
        mock_s.fallback_llm_api_key = ""
        mock_s.fallback_llm_base_url = ""
        mock_s.fallback_llm_model = ""
        mock_s.openai_api_key = "sk_test"
        mock_s.openai_llm_model = "gpt-4o-mini"

        targets = resolve_llm_targets("chat")
        assert len(targets) == 1
        assert targets[0].base_url == OPENAI_DEFAULT_BASE_URL
        assert targets[0].model == "gpt-4o-mini"


@pytest.mark.anyio
async def test_fallback_triggers_on_429_and_not_on_400():
    with patch("app.services.llm.settings") as mock_s:
        mock_s.llm_api_key = ""
        mock_s.llm_base_url = ""
        mock_s.groq_api_key = "gsk_test"
        mock_s.groq_base_url = "https://api.groq.com/openai/v1"
        mock_s.llm_model = "primary-model"
        mock_s.okf_model = ""
        mock_s.fallback_llm_api_key = ""
        mock_s.fallback_llm_base_url = ""
        mock_s.fallback_llm_model = "fallback-model"
        mock_s.openai_api_key = ""
        mock_s.openai_llm_model = "gpt-4o-mini"

        calls = []

        def fake_factory(base_url, api_key):
            async def create(**kwargs):
                calls.append(kwargs["model"])
                if kwargs["model"] == "primary-model":
                    raise RuntimeError("Error code: 429 rate_limit_exceeded")
                return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="ok"))])

            return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))

        _, used = await run_chat_completion_with_fallback(
            purpose="chat",
            messages=[{"role": "user", "content": "hi"}],
            temperature=0.1,
            max_tokens=100,
            client_factory=fake_factory,
        )
        assert calls == ["primary-model", "fallback-model"]
        assert used.model == "fallback-model"

        # Non-retryable 400 stops immediately without wasting fallback
        calls_400 = []

        def bad_factory(base_url, api_key):
            async def create(**kwargs):
                calls_400.append(kwargs["model"])
                raise RuntimeError("Error code: 400 invalid_request_error")

            return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))

        with pytest.raises(RuntimeError, match="400"):
            await run_chat_completion_with_fallback(
                purpose="chat",
                messages=[{"role": "user", "content": "hi"}],
                temperature=0.1,
                max_tokens=100,
                client_factory=bad_factory,
            )
        assert calls_400 == ["primary-model"]
