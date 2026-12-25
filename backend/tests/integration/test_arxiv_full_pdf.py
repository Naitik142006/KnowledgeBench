import uuid
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.auth import create_access_token, get_password_hash
from app.db.database import AsyncSessionLocal
from app.db.models.user import User
from app.main import app
from app.services.connectors.arxiv import ArxivConnector


@pytest.fixture
def anyio_backend():
    return "asyncio"


class _FakeStreamResponse:
    def __init__(self, status_code: int, chunks: list[bytes]):
        self.status_code = status_code
        self._chunks = chunks

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def aiter_bytes(self, chunk_size: int = 65536):
        for c in self._chunks:
            yield c


class _FakeAsyncClient:
    def __init__(self, resp: _FakeStreamResponse):
        self._resp = resp

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    def stream(self, method: str, url: str, headers=None):
        return self._resp


@pytest.mark.anyio
async def test_download_pdf_validation_and_guards():
    conn = ArxivConnector()

    # SSRF / invalid arXiv IDs must be rejected immediately
    assert await conn.download_pdf("../etc/passwd") is None
    assert await conn.download_pdf("http://evil.com/paper") is None
    assert await conn.download_pdf("") is None

    # HTML / non-PDF response must be rejected
    html_resp = _FakeStreamResponse(200, [b"<html>rate limited</html>"])
    with patch("app.services.connectors.arxiv.httpx.AsyncClient", return_value=_FakeAsyncClient(html_resp)):
        assert await conn.download_pdf("2603.04715v1") is None

    # Oversized PDF must be rejected
    big_resp = _FakeStreamResponse(200, [b"%PDF-1.7 ", b"A" * 2048])
    with patch("app.services.connectors.arxiv.httpx.AsyncClient", return_value=_FakeAsyncClient(big_resp)):
        assert await conn.download_pdf("2603.04715v1", max_bytes=1024) is None

    # Valid PDF succeeds
    valid_bytes = b"%PDF-1.7\n%valid-content\n%%EOF"
    ok_resp = _FakeStreamResponse(200, [valid_bytes])
    with patch("app.services.connectors.arxiv.httpx.AsyncClient", return_value=_FakeAsyncClient(ok_resp)):
        assert await conn.download_pdf("2603.04715v1") == valid_bytes


@pytest.mark.anyio
async def test_arxiv_import_full_pdf_and_abstract_fallback():
    async with AsyncSessionLocal() as db:
        user = User(
            email=f"arxiv_pdf_{uuid.uuid4().hex[:6]}@lab.edu",
            hashed_password=get_password_hash("Pass123!"),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        token = create_access_token({"sub": str(user.id)})

    headers = {"Authorization": f"Bearer {token}"}
    fake_pdf = b"%PDF-1.7\n%dummy pdf bytes\n%%EOF"

    with patch("app.api.discovery.arxiv_connector.download_pdf", new=AsyncMock(return_value=fake_pdf)), \
         patch("app.api.discovery.dispatch_ingestion") as mock_dispatch:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r1 = await client.post(
                "/api/discovery/arxiv/import",
                json={
                    "arxiv_id": "2612.99991v1",
                    "title": "Full PDF Test Paper",
                    "authors": ["Alice"],
                    "abstract": "Short abstract.",
                },
                headers=headers,
            )
            assert r1.status_code == 202
            d1 = r1.json()
            assert d1["content_scope"] == "full_text"
            assert mock_dispatch.called
            assert mock_dispatch.call_args.kwargs["filename"].endswith(".pdf")

            # Duplicate import by same arxiv_id does not re-dispatch or duplicate
            mock_dispatch.reset_mock()
            r_dup = await client.post(
                "/api/discovery/arxiv/import",
                json={
                    "arxiv_id": "2612.99991v1",
                    "title": "Full PDF Test Paper",
                    "authors": ["Alice"],
                    "abstract": "Short abstract.",
                },
                headers=headers,
            )
            assert r_dup.status_code == 202
            assert r_dup.json()["id"] == d1["id"]
            assert r_dup.json()["content_scope"] == "full_text"
            assert not mock_dispatch.called

            # Verify GET /api/documents exposes full_text scope
            docs_resp = await client.get("/api/documents", headers=headers)
            assert docs_resp.status_code == 200
            matched = [d for d in docs_resp.json() if d["id"] == d1["id"]]
            assert len(matched) == 1
            assert matched[0]["content_scope"] == "full_text"

    # When arXiv PDF download fails, import honestly falls back to abstract_only
    with patch("app.api.discovery.arxiv_connector.download_pdf", new=AsyncMock(return_value=None)), \
         patch("app.api.discovery.dispatch_ingestion") as mock_dispatch:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            r2 = await client.post(
                "/api/discovery/arxiv/import",
                json={
                    "arxiv_id": "2612.99992v1",
                    "title": "Abstract Fallback Paper",
                    "authors": ["Bob"],
                    "abstract": "Only abstract available.",
                },
                headers=headers,
            )
            assert r2.status_code == 202
            d2 = r2.json()
            assert d2["content_scope"] == "abstract_only"
            assert mock_dispatch.call_args.kwargs["filename"].endswith(".txt")

            docs_resp = await client.get("/api/documents", headers=headers)
            matched = [d for d in docs_resp.json() if d["id"] == d2["id"]]
            assert len(matched) == 1
            assert matched[0]["content_scope"] == "abstract_only"
