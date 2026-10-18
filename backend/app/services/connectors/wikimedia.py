import hashlib
import urllib.parse
from datetime import datetime, timezone
import httpx
from tenacity import retry, stop_after_attempt, wait_exponential

from app.core.logging import logger
from app.services.connectors.base import BaseConnector, SourceDocument

class WikimediaConnector(BaseConnector):
    name = "wikimedia"

    @retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=6), reraise=False)
    async def search(self, query: str, max_results: int = 5) -> list[SourceDocument]:
        search_url = "https://en.wikipedia.org/w/api.php"
        search_params = {
            "action": "query",
            "list": "search",
            "srsearch": query,
            "format": "json",
            "srlimit": min(max_results, 6),
        }
        headers = {
            "User-Agent": "KnowledgeBench/1.0 (https://github.com/knowledgebench; mailto:bot@knowledgebench.local)"
        }

        search_data = {}
        try:
            async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
                resp = await client.get(search_url, params=search_params, headers=headers)
                resp.raise_for_status()
                search_data = resp.json()
        except Exception as e:
            logger.warning("wikimedia_search_failed", error=str(e), query=query)
            return []

        search_hits = search_data.get("query", {}).get("search", [])
        if not search_hits:
            return []

        results: list[SourceDocument] = []
        now = datetime.now(timezone.utc)

        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
            for hit in search_hits[:max_results]:
                title = hit.get("title", "")
                page_id = str(hit.get("pageid", ""))
                encoded_title = urllib.parse.quote(title.replace(" ", "_"))
                summary_url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{encoded_title}"

                try:
                    s_resp = await client.get(summary_url, headers=headers)
                    if s_resp.status_code == 200:
                        s_data = s_resp.json()
                        extract = s_data.get("extract", "")
                        page_url = s_data.get("content_urls", {}).get("desktop", {}).get("page", f"https://en.wikipedia.org/wiki/{encoded_title}")
                        timestamp_str = s_data.get("timestamp")

                        published_at = None
                        if timestamp_str:
                            try:
                                published_at = datetime.fromisoformat(timestamp_str.replace("Z", "+00:00"))
                            except Exception:
                                pass

                        if extract:
                            content = extract[:4000]
                            content_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()
                            results.append(SourceDocument(
                                source_id=f"wikimedia:{page_id or encoded_title}",
                                connector="wikimedia",
                                title=title,
                                url=page_url,
                                content=content,
                                snippet=extract[:300],
                                published_at=published_at,
                                retrieved_at=now,
                                content_hash=content_hash,
                                metadata={"description": s_data.get("description", "")}
                            ))
                except Exception as ex:
                    logger.warning("wikimedia_summary_failed", page_title=title, error=str(ex))

        return results
