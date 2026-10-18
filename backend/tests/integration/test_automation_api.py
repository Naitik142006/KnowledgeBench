import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app

@pytest.fixture
def anyio_backend():
    return "asyncio"

@pytest.mark.anyio
async def test_automation_api_endpoints():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Test Summary
        sum_resp = await client.get("/api/automation/summary")
        assert sum_resp.status_code == 200
        sum_data = sum_resp.json()
        assert "total_schedules" in sum_data
        assert "active_schedules" in sum_data

        # 2. Test List Schedules
        sch_resp = await client.get("/api/automation/schedules")
        assert sch_resp.status_code == 200
        schedules = sch_resp.json()
        assert isinstance(schedules, list)
        assert len(schedules) >= 5 # Default seeded schedules

        # 3. Test Create Schedule
        create_payload = {
            "name": "Integration Test Schedule",
            "query": "Test automated ingestion query",
            "frequency": "daily",
            "sources": ["arxiv", "wiki"],
            "is_active": True
        }
        create_resp = await client.post("/api/automation/schedules", json=create_payload)
        assert create_resp.status_code == 200
        new_sch = create_resp.json()
        assert new_sch["name"] == "Integration Test Schedule"
        sch_id = new_sch["id"]

        # 4. Test Update Schedule
        update_resp = await client.put(f"/api/automation/schedules/{sch_id}", json={"is_active": False})
        assert update_resp.status_code == 200
        assert update_resp.json()["is_active"] is False

        # 5. Test List Job Runs
        runs_resp = await client.get("/api/automation/job-runs")
        assert runs_resp.status_code == 200
        assert isinstance(runs_resp.json(), list)

        # 6. Test List Alerts
        alerts_resp = await client.get("/api/automation/alerts")
        assert alerts_resp.status_code == 200
        assert isinstance(alerts_resp.json(), list)

        # 7. Cleanup: Delete created schedule
        del_resp = await client.delete(f"/api/automation/schedules/{sch_id}")
        assert del_resp.status_code == 200
