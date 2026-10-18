import pytest
import asyncio
from app.db.database import engine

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
