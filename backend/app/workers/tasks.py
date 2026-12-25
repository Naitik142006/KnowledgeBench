import asyncio
import uuid
from celery.exceptions import SoftTimeLimitExceeded
from celery.utils.log import get_task_logger
from sqlalchemy import select

from app.db.database import AsyncSessionLocal
from app.db.models.library import Document
from app.services.ingestion.pipeline import process_document_ingestion
from app.services.ingestion.storage import get_storage_backend
from app.workers.celery_app import celery_app

logger = get_task_logger(__name__)


def _run_async(coro):
    try:
        loop = asyncio.get_event_loop()
    except RuntimeError:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
    if loop.is_running():
        new_loop = asyncio.new_event_loop()
        return new_loop.run_until_complete(coro)
    return loop.run_until_complete(coro)


async def _mark_document_error(doc_id: uuid.UUID, message: str):
    async with AsyncSessionLocal() as db:
        doc = (await db.execute(select(Document).where(Document.id == doc_id))).scalar_one_or_none()
        if doc:
            doc.processing_status = "error"
            doc.error_message = message
            await db.commit()


@celery_app.task(
    bind=True,
    autoretry_for=(ConnectionError, TimeoutError, OSError),
    retry_backoff=True,
    retry_backoff_max=120,
    max_retries=3,
)
def ingest_document_task(
    self,
    document_id_str: str,
    filename: str,
    storage_path: str | None = None,
    inline_text: str | None = None,
):
    """Durable Celery task for document ingestion (extraction, chunking, embeddings, OKF)."""
    doc_id = uuid.UUID(document_id_str)
    if inline_text is not None:
        file_bytes = inline_text.encode("utf-8")
    elif storage_path:
        storage = get_storage_backend()
        file_bytes = storage.read_bytes(storage_path)
    else:
        raise ValueError("Either storage_path or inline_text must be provided.")

    logger.info(f"celery_ingest_start doc_id={document_id_str} filename={filename}")

    async def _execute():
        async with AsyncSessionLocal() as db:
            doc = await process_document_ingestion(
                document_id=doc_id,
                file_bytes=file_bytes,
                filename=filename,
                db=db,
            )
            return {
                "document_id": document_id_str,
                "status": doc.processing_status if doc else "missing",
                "chunk_count": doc.chunk_count if doc else 0,
            }

    try:
        return _run_async(_execute())
    except SoftTimeLimitExceeded:
        logger.error(f"celery_ingest_soft_timeout doc_id={document_id_str}")
        _run_async(_mark_document_error(doc_id, "Document ingestion timed out. Please retry with a smaller file."))
        raise
