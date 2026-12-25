import asyncio
import hashlib
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Optional
import httpx
from tenacity import retry, stop_after_attempt, wait_exponential

from app.core.logging import logger
from app.services.connectors.base import BaseConnector, SourceDocument

# Simple in-memory TTL cache for recent/trending arXiv papers (30 minutes)
_RECENT_CACHE_TTL_SECONDS = 1800
_recent_cache: dict[tuple[str, ...], tuple[float, list[SourceDocument]]] = {}

DEFAULT_TRENDING_CATEGORIES = ["cs.AI", "cs.LG", "cs.CL"]


class ArxivConnector(BaseConnector):
    name = "arxiv"

    def _strip_text(self, text: str) -> str:
        if not text:
            return ""
        clean = re.sub(r"\s+", " ", text).strip()
        return clean

    def _parse_feed(self, xml_text: str) -> list[SourceDocument]:
        results: list[SourceDocument] = []
        now = datetime.now(timezone.utc)

        try:
            root = ET.fromstring(xml_text)
            ns = {"atom": "http://www.w3.org/2005/Atom"}

            for entry in root.findall("atom:entry", ns):
                raw_id = entry.findtext("atom:id", "", ns).strip()
                title = self._strip_text(entry.findtext("atom:title", "", ns))
                summary = self._strip_text(entry.findtext("atom:summary", "", ns))
                published_str = entry.findtext("atom:published", "", ns).strip()

                published_at = None
                if published_str:
                    try:
                        published_at = datetime.fromisoformat(published_str.replace("Z", "+00:00"))
                    except Exception:
                        pass

                authors = [
                    self._strip_text(author.findtext("atom:name", "", ns))
                    for author in entry.findall("atom:author", ns)
                ]

                content = summary[:4000]
                content_hash = hashlib.sha256(content.encode("utf-8")).hexdigest()
                arxiv_id = raw_id.split("/abs/")[-1] if "/abs/" in raw_id else raw_id

                results.append(SourceDocument(
                    source_id=f"arxiv:{arxiv_id}",
                    connector="arxiv",
                    title=title,
                    url=raw_id,
                    content=content,
                    snippet=summary[:300],
                    published_at=published_at,
                    retrieved_at=now,
                    content_hash=content_hash,
                    metadata={"authors": authors, "arxiv_id": arxiv_id}
                ))
        except Exception as e:
            logger.error("arxiv_parse_error", error=str(e))

        return results

    @retry(stop=stop_after_attempt(3), wait=wait_exponential(multiplier=1, min=2, max=6), reraise=False)
    async def search(self, query: str, max_results: int = 10) -> list[SourceDocument]:
        url = "http://export.arxiv.org/api/query"
        # Sanitize query for arXiv syntax
        clean_q = re.sub(r"[^\w\s-]", "", query).strip()
        params = {
            "search_query": f"all:{clean_q}",
            "start": 0,
            "max_results": min(max_results, 15),
            "sortBy": "relevance",
            "sortOrder": "descending",
        }

        # arXiv asks for friendly User-Agent and polite rate limiting
        headers = {
            "User-Agent": "KnowledgeBench/1.0 (https://github.com/knowledgebench; mailto:bot@knowledgebench.local)"
        }

        await asyncio.sleep(0.5)

        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
                resp = await client.get(url, params=params, headers=headers)
                resp.raise_for_status()
                xml_text = resp.text
        except Exception as e:
            logger.warning("arxiv_fetch_failed", error=str(e), query=query)
            return []

        return self._parse_feed(xml_text)

    async def fetch_recent(
        self,
        categories: Optional[list[str]] = None,
        max_results: int = 16,
        force_refresh: bool = False,
    ) -> list[SourceDocument]:
        """Fetch recently submitted papers from arXiv across selected CS/AI categories."""
        cats = tuple(sorted(categories or DEFAULT_TRENDING_CATEGORIES))
        cached = _recent_cache.get(cats)
        now_mono = time.monotonic()

        if cached and not force_refresh:
            cached_at, cached_docs = cached
            if (now_mono - cached_at) < _RECENT_CACHE_TTL_SECONDS and len(cached_docs) >= min(max_results, 4):
                return cached_docs[:max_results]

        url = "http://export.arxiv.org/api/query"
        cat_query = " OR ".join(f"cat:{c}" for c in cats)
        params = {
            "search_query": cat_query,
            "start": 0,
            "max_results": min(max(max_results, 4), 25),
            "sortBy": "submittedDate",
            "sortOrder": "descending",
        }
        headers = {
            "User-Agent": "KnowledgeBench/1.0 (https://github.com/knowledgebench; mailto:bot@knowledgebench.local)"
        }

        try:
            async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
                resp = await client.get(url, params=params, headers=headers)
                resp.raise_for_status()
                docs = self._parse_feed(resp.text)
        except Exception as e:
            logger.warning("arxiv_recent_fetch_failed", error=str(e), categories=list(cats))
            # Return stale cache if available rather than empty when temporarily unreachable
            return cached[1][:max_results] if cached else []

        if docs:
            _recent_cache[cats] = (now_mono, docs)
            return docs[:max_results]

        return cached[1][:max_results] if cached else []
