import uuid
from fastapi import BackgroundTasks
from app.core.config import settings
from app.core.logging import logger
from app.db.database import AsyncSessionLocal
from app.services.ingestion.pipeline import process_document_ingestion


async def _run_local_ingestion(document_id: uuid.UUID, file_bytes: bytes, filename: str):
    async with AsyncSessionLocal() as db:
        await process_document_ingestion(
            document_id=document_id,
            file_bytes=file_bytes,
            filename=filename,
            db=db,
        )


def dispatch_ingestion(
    background_tasks: BackgroundTasks,
    document_id: uuid.UUID,
    file_bytes: bytes,
    filename: str,
    storage_path: str | None = None,
    inline_text: str | None = None,
) -> str:
    """Dispatches document ingestion to Celery/Redis when enabled, or falls back cleanly
    to FastAPI BackgroundTasks for zero-dependency local development.
    Returns dispatch mode: 'celery' or 'background_tasks'.
    """
    if settings.use_celery_worker:
        try:
            from app.workers.tasks import ingest_document_task
            ingest_document_task.delay(
                str(document_id),
                filename,
                storage_path=storage_path,
                inline_text=inline_text,
            )
            logger.info(f"ingestion_dispatched_celery doc_id={document_id}")
            return "celery"
        except Exception as e:
            logger.warning(f"celery_dispatch_failed_fallback_local doc_id={document_id} error={e}")

    background_tasks.add_task(_run_local_ingestion, document_id, file_bytes, filename)
    return "background_tasks"
