import asyncio
import atexit
import os
import shutil
import tempfile
import pytest

# Isolate pytest from the real developer database, uploads, and OKF bundles
_TEST_TMP_DIR = tempfile.mkdtemp(prefix="knowledgebench_pytest_")
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{os.path.join(_TEST_TMP_DIR, 'test.db').replace(os.sep, '/')}"
os.environ["UPLOAD_STORAGE_DIR"] = os.path.join(_TEST_TMP_DIR, "uploads")
os.environ["OKF_BUNDLES_DIR"] = os.path.join(_TEST_TMP_DIR, "okf_bundles")
os.makedirs(os.environ["UPLOAD_STORAGE_DIR"], exist_ok=True)
os.makedirs(os.environ["OKF_BUNDLES_DIR"], exist_ok=True)

from app.core.config import get_settings  # noqa: E402

get_settings.cache_clear()

from app.db.database import engine, init_db  # noqa: E402


def _cleanup_tmp_dir() -> None:
    try:
        shutil.rmtree(_TEST_TMP_DIR, ignore_errors=True)
    except Exception:
        pass


atexit.register(_cleanup_tmp_dir)


def pytest_sessionstart(session):
    """Initialize schema in the isolated temporary pytest database."""
    asyncio.run(init_db())


@pytest.fixture(autouse=True)
def cleanup_database_connections():
    """Safely disposes connection pool after each test so each test gets clean connections without warnings."""
    yield
    try:
        try:
            loop = asyncio.get_event_loop()
        except RuntimeError:
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
        if not loop.is_closed():
            if loop.is_running():
                asyncio.create_task(engine.dispose())
            else:
                loop.run_until_complete(engine.dispose())
    except Exception:
        pass


def pytest_sessionfinish(session, exitstatus):
    """Dispose SQLAlchemy engine and remove temporary pytest storage directory."""
    try:
        loop = asyncio.get_event_loop()
        if not loop.is_closed():
            loop.run_until_complete(engine.dispose())
    except Exception:
        pass
    _cleanup_tmp_dir()
