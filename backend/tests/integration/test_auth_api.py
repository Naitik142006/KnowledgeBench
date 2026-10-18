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
        # 1. Test Demo Login
        demo_resp = await client.post("/api/auth/demo-login")
        assert demo_resp.status_code == 200
        demo_data = demo_resp.json()
        assert "access_token" in demo_data
        assert demo_data["token_type"] == "bearer"
        assert demo_data["user"]["email"] == "naitik@example.com"
        demo_token = demo_data["access_token"]

        # 2. Test Get Current Profile with Token
        me_resp = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {demo_token}"})
        assert me_resp.status_code == 200
        me_data = me_resp.json()
        assert me_data["user"]["email"] == "naitik@example.com"

        # 3. Test Register New User
        unique_email = f"user_{uuid.uuid4().hex[:8]}@kbtest.org"
        reg_payload = {
            "email": unique_email,
            "password": "PasswordTest123!",
            "workspace_name": "Test Lab"
        }
        reg_resp = await client.post("/api/auth/register", json=reg_payload)
        assert reg_resp.status_code == 200
        reg_data = reg_resp.json()
        assert reg_data["user"]["email"] == unique_email
        assert reg_data["workspace"]["name"] == "Test Lab"

        # 4. Test Login with newly registered user
        login_resp = await client.post("/api/auth/login", json={"email": unique_email, "password": "PasswordTest123!"})
        assert login_resp.status_code == 200
        assert "access_token" in login_resp.json()

        # 5. Test Research History
        hist_resp = await client.get("/api/research/history")
        assert hist_resp.status_code == 200
        history_items = hist_resp.json()
        assert isinstance(history_items, list)
        assert len(history_items) > 0
        assert "question" in history_items[0]
        assert "winner" in history_items[0]
