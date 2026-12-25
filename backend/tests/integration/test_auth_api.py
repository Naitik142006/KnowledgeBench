import pytest
import uuid
from httpx import AsyncClient, ASGITransport
from app.main import app


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.anyio
async def test_auth_and_history_endpoints():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Register User A
        email_a = f"user_a_{uuid.uuid4().hex[:8]}@kbtest.org"
        reg_a = await client.post("/api/auth/register", json={
            "email": email_a,
            "password": "PasswordTest123!",
            "workspace_name": "Lab A",
        })
        assert reg_a.status_code == 200
        token_a = reg_a.json()["access_token"]
        headers_a = {"Authorization": f"Bearer {token_a}"}

        # 2. Register User B
        email_b = f"user_b_{uuid.uuid4().hex[:8]}@kbtest.org"
        reg_b = await client.post("/api/auth/register", json={
            "email": email_b,
            "password": "PasswordTest123!",
            "workspace_name": "Lab B",
        })
        assert reg_b.status_code == 200
        token_b = reg_b.json()["access_token"]
        headers_b = {"Authorization": f"Bearer {token_b}"}

        # 3. Profile check
        me_resp = await client.get("/api/auth/me", headers=headers_a)
        assert me_resp.status_code == 200
        assert me_resp.json()["user"]["email"] == email_a

        # 4. Unauthenticated requests to ALL private routes must return 401
        for method, path in [
            ("GET", "/api/auth/me"),
            ("GET", "/api/collections"),
            ("GET", "/api/documents"),
            ("GET", "/api/research/sessions"),
            ("GET", "/api/research/history"),
            ("GET", "/api/knowledge/graph"),
            ("GET", "/api/knowledge/concepts"),
            ("GET", "/api/knowledge/files"),
            ("GET", "/api/discovery/arxiv/search?query=rag"),
        ]:
            resp = await client.request(method, path)
            assert resp.status_code == 401, f"Expected 401 for unauthenticated {method} {path}, got {resp.status_code}"

        # 5. Cross-user isolation: User A creates a collection; User B cannot view or attach to it
        col_resp = await client.post("/api/collections", json={"name": "Private A"}, headers=headers_a)
        assert col_resp.status_code == 201
        col_a_id = col_resp.json()["id"]

        b_get = await client.get(f"/api/collections/{col_a_id}", headers=headers_b)
        assert b_get.status_code == 404

        b_list_docs = await client.get(f"/api/documents?collection_id={col_a_id}", headers=headers_b)
        assert b_list_docs.status_code == 404

        b_graph = await client.get(f"/api/knowledge/graph?collection_id={col_a_id}", headers=headers_b)
        assert b_graph.status_code == 404

        # User B with 0 docs sees empty graph, concepts, and files (never other users' OKF data)
        b_all_graph = await client.get("/api/knowledge/graph", headers=headers_b)
        assert b_all_graph.status_code == 200
        assert b_all_graph.json()["nodes"] == []
        assert b_all_graph.json()["edges"] == []
        assert b_all_graph.json()["git_commit_sha"] is None

        b_concepts = await client.get("/api/knowledge/concepts", headers=headers_b)
        assert b_concepts.status_code == 200
        assert b_concepts.json() == []

        b_files = await client.get("/api/knowledge/files", headers=headers_b)
        assert b_files.status_code == 200
        assert b_files.json()["bundles"] == []

        # 6. Upload validation: reject bad extension, fake PDF header, and binary .txt
        bad_ext = await client.post(
            "/api/documents/upload",
            files={"file": ("malware.exe", b"MZ1234", "application/octet-stream")},
            headers=headers_a,
        )
        assert bad_ext.status_code == 400

        fake_pdf = await client.post(
            "/api/documents/upload",
            files={"file": ("fake.pdf", b"not actually a pdf", "application/pdf")},
            headers=headers_a,
        )
        assert fake_pdf.status_code == 400

        bin_txt = await client.post(
            "/api/documents/upload",
            files={"file": ("evil.txt", b"hello\x00world", "text/plain")},
            headers=headers_a,
        )
        assert bin_txt.status_code == 400

        # Empty upload rejected
        empty_txt = await client.post(
            "/api/documents/upload",
            files={"file": ("empty.txt", b"", "text/plain")},
            headers=headers_a,
        )
        assert empty_txt.status_code == 400

        # User B cannot upload into User A's collection
        cross_upload = await client.post(
            "/api/documents/upload",
            files={"file": ("notes.txt", b"safe text content", "text/plain")},
            data={"collection_id": col_a_id},
            headers=headers_b,
        )
        assert cross_upload.status_code == 404

        # 7. Login check & empty history for new user
        login_resp = await client.post("/api/auth/login", json={"email": email_a, "password": "PasswordTest123!"})
        assert login_resp.status_code == 200
        assert "access_token" in login_resp.json()

        hist_resp = await client.get("/api/research/history", headers=headers_a)
        assert hist_resp.status_code == 200
        assert hist_resp.json() == []
