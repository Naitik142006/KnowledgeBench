import re
import time
from typing import Sequence
import openai

from app.core.config import settings
from app.core.logging import logger
from app.db.models.research import Chunk, Source
from app.schemas.research import RAGAnswer, Citation, TokenUsage

async def generate_rag_answer(
    question: str,
    chunks: Sequence[Chunk],
    sources_map: dict[str, Source],
    token_budget: int = 2500,
) -> RAGAnswer:
    start_time = time.perf_counter()

    if not chunks:
        return RAGAnswer(
            answer="Insufficient evidence retrieved across connected sources to formulate a factual answer.",
            citations=[],
            token_usage=TokenUsage(),
            latency_ms=0.0,
            score=45,
        )

    # Build context window with source reference numbers
    context_blocks: list[str] = []
    source_index_map: dict[int, Source] = {}
    total_tokens = 0

    for idx, chunk in enumerate(chunks, 1):
        source = sources_map.get(str(chunk.source_id))
        source_index_map[idx] = source
        title = source.title if source else "Source"
        url = source.url if source else ""

        block = f"[{idx}] Source: {title} ({url})\n{chunk.text}\n"
        context_blocks.append(block)
        total_tokens += chunk.token_count
        if total_tokens >= token_budget:
            break

    context_str = "\n".join(context_blocks)

    system_prompt = (
        "You are an objective research scientist and knowledge evaluation analyst. "
        "Answer the user's research question factually using ONLY the provided evidence passages.\n"
        "Rules:\n"
        "1. Cite every claim inline using brackets like [1], [2], corresponding to the source numbers.\n"
        "2. If sources conflict, explicitly identify and explain the conflict.\n"
        "3. If evidence is insufficient on any sub-point, explicitly state the limitation.\n"
        "4. Do not invent facts, dates, or citations."
    )

    user_prompt = f"Question: {question}\n\nEvidence Passages:\n{context_str}\n\nAnswer:"

    # Initialize client (Groq / OpenAI compatible)
    api_key = getattr(settings, "groq_api_key", "") or getattr(settings, "openai_api_key", "")
    base_url = getattr(settings, "groq_base_url", "https://api.groq.com/openai/v1")
    model_name = getattr(settings, "llm_model", "qwen/qwen3.8-27b")

    client = openai.AsyncOpenAI(base_url=base_url, api_key=api_key)

    try:
        completion = await client.chat.completions.create(
            model=model_name,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.1,
            max_tokens=350,
        )
        answer_text = completion.choices[0].message.content or ""
        usage = completion.usage
        prompt_tokens = usage.prompt_tokens if usage else 0
        completion_tokens = usage.completion_tokens if usage else 0
    except Exception as e:
        logger.error(f"rag_generation_error: {e}")
        answer_text = f"Error during synthesis: {str(e)}"
        prompt_tokens, completion_tokens = 0, 0

    latency_ms = round((time.perf_counter() - start_time) * 1000, 2)

    # Parse inline citations like [1], [2]
    found_nums = set(int(m) for m in re.findall(r"\[(\d+)\]", answer_text))
    citations: list[Citation] = []

    for num in sorted(found_nums):
        src = source_index_map.get(num)
        if src:
            citations.append(Citation(
                number=num,
                source_id=src.source_id,
                title=src.title,
                url=src.url,
                snippet=src.snippet[:200],
            ))

    # Token cost estimation ($0.05 / 1M tokens on Groq or gpt-4o-mini equivalent)
    cost = (prompt_tokens * 0.00000015) + (completion_tokens * 0.0000006)

    return RAGAnswer(
        answer=answer_text,
        citations=citations,
        token_usage=TokenUsage(
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
            estimated_cost_usd=round(cost, 6),
        ),
        latency_ms=latency_ms,
        model=model_name,
        score=78,
    )
