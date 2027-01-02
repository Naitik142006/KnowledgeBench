import asyncio
from dataclasses import dataclass
from typing import Any, Callable, List, Literal, Optional
import openai

from app.core.config import settings
from app.core.logging import logger

OPENAI_DEFAULT_BASE_URL = "https://api.openai.com/v1"


@dataclass(frozen=True)
class LLMTarget:
    name: str
    base_url: str
    api_key: str
    model: str


def _is_retryable_provider_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return any(
        token in msg
        for token in (
            "429",
            "rate_limit",
            "rate limit",
            "too many requests",
            "503",
            "502",
            "500",
            "overloaded",
            "timeout",
            "connection error",
            "json_validate_failed",
        )
    )


def resolve_llm_targets(purpose: Literal["chat", "okf"] = "chat") -> List[LLMTarget]:
    """Resolves ordered, deduplicated LLM targets supporting:
    - Separate model for background OKF extraction (`OKF_MODEL`) vs user Q&A (`LLM_MODEL`)
    - Pure OpenAI or any OpenAI-compatible provider (fixes sending OpenAI keys to Groq URL)
    - Optional fallback model (`FALLBACK_LLM_MODEL`) or secondary provider (`FALLBACK_LLM_*` / `OPENAI_API_KEY`)
    """
    targets: List[LLMTarget] = []
    seen: set[tuple[str, str, str]] = set()

    def _add(name: str, base_url: str, api_key: str, model: str) -> None:
        key_clean = (api_key or "").strip()
        url_clean = (base_url or "").strip().rstrip("/")
        model_clean = (model or "").strip()
        if not key_clean or not url_clean or not model_clean:
            return
        sig = (url_clean, key_clean, model_clean)
        if sig in seen:
            return
        seen.add(sig)
        targets.append(LLMTarget(name=name, base_url=url_clean, api_key=key_clean, model=model_clean))

    # Determine primary provider cleanly
    if (settings.llm_api_key or "").strip():
        primary_key = settings.llm_api_key
        primary_url = settings.llm_base_url or settings.groq_base_url
        primary_model = settings.llm_model
    elif (settings.groq_api_key or "").strip():
        primary_key = settings.groq_api_key
        primary_url = settings.llm_base_url or settings.groq_base_url
        primary_model = settings.llm_model
    elif (settings.openai_api_key or "").strip():
        primary_key = settings.openai_api_key
        primary_url = settings.llm_base_url or OPENAI_DEFAULT_BASE_URL
        primary_model = settings.openai_llm_model or settings.llm_model
    else:
        primary_key = ""
        primary_url = settings.llm_base_url or settings.groq_base_url
        primary_model = settings.llm_model

    desired_primary_model = (
        (settings.okf_model or "").strip() if purpose == "okf" else ""
    ) or primary_model

    _add(f"{purpose}_primary", primary_url, primary_key, desired_primary_model)

    # Secondary fallback: explicit FALLBACK_LLM_* first
    if (settings.fallback_llm_model or "").strip() or (settings.fallback_llm_api_key or "").strip():
        fb_key = (settings.fallback_llm_api_key or "").strip() or primary_key
        fb_url = (settings.fallback_llm_base_url or "").strip() or primary_url
        fb_model = (settings.fallback_llm_model or "").strip() or primary_model
        _add(f"{purpose}_fallback", fb_url, fb_key, fb_model)

    # If primary was a non-OpenAI provider and OPENAI_API_KEY is also configured, add OpenAI as last-resort fallback
    if (settings.openai_api_key or "").strip() and primary_url.rstrip("/") != OPENAI_DEFAULT_BASE_URL:
        _add(
            f"{purpose}_openai_fallback",
            OPENAI_DEFAULT_BASE_URL,
            settings.openai_api_key,
            settings.openai_llm_model or "gpt-4o-mini",
        )

    # For background OKF extraction, if OKF_MODEL differed from LLM_MODEL, allow LLM_MODEL as fallback too
    if purpose == "okf" and desired_primary_model != primary_model:
        _add("okf_main_model_fallback", primary_url, primary_key, primary_model)

    return targets


async def run_chat_completion_with_fallback(
    *,
    purpose: Literal["chat", "okf"],
    messages: list[dict[str, str]],
    temperature: float,
    max_tokens: int,
    response_format: Optional[dict[str, Any]] = None,
    client_factory: Callable[..., Any] = openai.AsyncOpenAI,
) -> tuple[Any, LLMTarget]:
    """Executes chat.completions.create across resolved targets, falling back automatically
    on rate limits (429), timeouts, or transient 5xx errors.
    """
    targets = resolve_llm_targets(purpose)
    if not targets:
        raise RuntimeError("No LLM API key configured.")

    last_err: Optional[Exception] = None
    for idx, target in enumerate(targets):
        try:
            client = client_factory(base_url=target.base_url, api_key=target.api_key)
            kwargs: dict[str, Any] = {
                "model": target.model,
                "messages": messages,
                "temperature": temperature,
                "max_tokens": max_tokens,
            }
            if response_format is not None:
                kwargs["response_format"] = response_format
            # Reasoning models like openai/gpt-oss-* spend max_tokens on hidden thinking unless capped.
            # Pass via extra_body so pinned openai==1.30.1 forwards it cleanly to Groq/OpenAI-compat APIs.
            if "gpt-oss" in target.model.lower() and purpose == "okf":
                kwargs["extra_body"] = {"reasoning_effort": "low"}
            completion = await client.chat.completions.create(**kwargs)
            return completion, target
        except Exception as exc:
            last_err = exc
            has_more = idx < len(targets) - 1
            if has_more and _is_retryable_provider_error(exc):
                logger.warning(
                    "llm_fallback_triggered",
                    purpose=purpose,
                    failed_target=target.name,
                    failed_model=target.model,
                    next_target=targets[idx + 1].name,
                    next_model=targets[idx + 1].model,
                )
                continue
            raise

    assert last_err is not None
    raise last_err


# Event-loop-safe semaphore cache to serialize background OKF extraction without pytest loop conflicts
_okf_semaphores: dict[int, asyncio.Semaphore] = {}


def get_okf_extraction_semaphore() -> asyncio.Semaphore:
    loop = asyncio.get_running_loop()
    loop_id = id(loop)
    sem = _okf_semaphores.get(loop_id)
    if sem is None:
        sem = asyncio.Semaphore(max(1, settings.okf_extraction_concurrency))
        _okf_semaphores[loop_id] = sem
    return sem
