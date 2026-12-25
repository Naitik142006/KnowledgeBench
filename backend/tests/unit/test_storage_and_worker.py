import uuid
import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app
from app.services.ingestion.storage import LocalStorageBackend
from app.workers.dispatcher import dispatch_ingestion
from fastapi import BackgroundTasks


def test_local_storage_roundtrip_and_traversal_blocked(tmp_path):
    store = LocalStorageBackend(base_dir=tmp_path)
    key = store.save_bytes(b"hello world", ".txt")
    assert store.exists(key) is True
    assert store.read_bytes(key) == b"hello world"
    store.delete(key)
    assert store.exists(key) is False

    # Traversal attempts must be blocked
    assert store.exists("../../etc/passwd") is False
    with pytest.raises(FileNotFoundError):
        store.read_bytes("../../etc/passwd")


def test_dispatcher_falls_back_to_background_tasks_locally():
    bg = BackgroundTasks()
    mode = dispatch_ingestion(
        background_tasks=bg,
        document_id=uuid.uuid4(),
        file_bytes=b"sample",
        filename="sample.txt",
    )
    assert mode == "background_tasks"
    assert len(bg.tasks) == 1


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.anyio
async def test_health_ready_endpoint():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/api/health/ready")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ready"
        assert data["database"]["connected"] is True
        assert data["worker_mode"] in ("celery", "background_tasks")
