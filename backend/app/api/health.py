from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.database import get_db

router = APIRouter()


@router.get("/health", tags=["Health"])
async def health_check():
    """Fast liveness probe."""
    return {"status": "ok", "service": "knowledgebench-api"}


@router.get("/health/ready", tags=["Health"])
async def readiness_check(db: AsyncSession = Depends(get_db)):
    """Readiness probe verifying database connectivity and configured worker mode."""
    db_ok = False
    dialect = "unknown"
    try:
        bind = db.get_bind()
        dialect = bind.dialect.name if bind is not None else "unknown"
        await db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    status_code = 200 if db_ok else 503
    payload = {
        "status": "ready" if db_ok else "degraded",
        "database": {"connected": db_ok, "dialect": dialect},
        "worker_mode": "celery" if settings.use_celery_worker else "background_tasks",
    }
    return JSONResponse(status_code=status_code, content=payload)
