import hashlib
import re
from datetime import datetime, timezone
import httpx
from tenacity import retry, stop_after_attempt, wait_exponential

from app.core.config import settings
from app.core.logging import logger
from app.services.connectors.base import BaseConnector, SourceDocument

try:
    from duckduckgo_search import DDGS
    HAS_DDGS = True
except ImportError:
    try:
        from ddgs import DDGS
        HAS_DDGS = True
    except ImportError:
        HAS_DDGS = False

class WebSearchConnector(BaseConnector):
    name = "web"

    def _strip_html(self, text: str) -> str:
        clean = re.sub(r"<[^>]+>", "", text)
        clean = re.sub(r"\s+", " ", clean).strip()
        return clean

    @retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=6), reraise=False)
    async def _fetch_brave(self, query: str, max_results: int) -> list[SourceDocument]:
        url = "https://api.search.brave.com/res/v1/web/search"
        headers = {
            "Accept": "application/json",
            "X-Subscription-Token": settings.brave_api_key,
            "User-Agent": "KnowledgeBench/1.0"
        }
        params = {"q": query, "count": min(max_results, 20)}

        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url, headers=headers, params=params)
            resp.raise_for_status()
            data = resp.json()

        results = []
        now = datetime.now(timezone.utc)
        for item in data.get("web", {}).get("results", []):
            title = self._strip_html(item.get("title", ""))
            link = item.get("url", "")
            desc = self._strip_html(item.get("description", ""))
            content = desc[:4000]
            content_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()

            results.append(SourceDocument(
                source_id=f"brave:{link}",
                connector="brave",
                title=title,
                url=link,
                content=content,
                snippet=desc[:300],
                retrieved_at=now,
                content_hash=content_hash,
                metadata={"brave_score": item.get("page_age")}
            ))
        return results

    async def _fetch_ddg(self, query: str, max_results: int) -> list[SourceDocument]:
        if not HAS_DDGS:
            return []
        now = datetime.now(timezone.utc)
        results = []
        try:
            ddgs = DDGS()
            raw_results = list(ddgs.text(query, max_results=max_results))
            for item in raw_results:
                title = self._strip_html(item.get("title", ""))
                link = item.get("href", "")
                snippet = self._strip_html(item.get("body", ""))
                content = snippet[:4000]
                content_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()

                results.append(SourceDocument(
                    source_id=f"web:{link}",
                    connector="web",
                    title=title,
                    url=link,
                    content=content,
                    snippet=snippet[:300],
                    retrieved_at=now,
                    content_hash=content_hash,
                    metadata={"provider": "duckduckgo"}
                ))
        except Exception as e:
            logger.warning("duckduckgo_search_error", error=str(e), query=query)
        return results

    async def search(self, query: str, max_results: int = 10) -> list[SourceDocument]:
        if settings.brave_api_key and settings.brave_api_key.strip():
            try:
                brave_res = await self._fetch_brave(query, max_results)
                if brave_res:
                    return brave_res
            except Exception as e:
                logger.warning("brave_search_failed_falling_back_to_ddg", error=str(e))

        # Fallback to DuckDuckGo search
        return await self._fetch_ddg(query, max_results)
