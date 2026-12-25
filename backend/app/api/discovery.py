import uuid
import hashlib
from typing import List, Optional, Tuple
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_db
from app.db.models.user import User, Workspace
from app.db.models.library import Document, CollectionDocument, Collection
from app.schemas.library import DocumentStatusResponse
from app.core.config import settings
from app.core.logging import logger
from app.services.connectors.arxiv import ArxivConnector
from app.services.ingestion.storage import get_storage_backend
from app.workers.dispatcher import dispatch_ingestion
from app.core.auth import get_current_user_and_workspace

router = APIRouter(prefix="/discovery", tags=["Discovery"])
arxiv_connector = ArxivConnector()
storage = get_storage_backend()


def _derive_content_scope(doc: Document) -> str:
    if doc.source_type == "arxiv" and not (doc.original_file_path or "").lower().endswith(".pdf"):
        return "abstract_only"
    return "full_text"


class ArxivPaper(BaseModel):
    arxiv_id: str
    title: str
    authors: List[str] = []
    abstract: str
    published_at: Optional[str] = None
    pdf_url: str


class ArxivImportRequest(BaseModel):
    arxiv_id: str = Field(..., min_length=1, max_length=100)
    title: str = Field(..., min_length=1, max_length=512)
    authors: List[str] = []
    abstract: str = Field(..., min_length=1, max_length=20000)
    collection_id: Optional[uuid.UUID] = None
    fetch_full_pdf: bool = True


@router.get("/arxiv/search", response_model=List[ArxivPaper])
async def search_arxiv(
    query: str,
    max_results: int = 10,
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    if not query or not query.strip():
        return []
    safe_max = max(1, min(max_results, 25))
    docs = await arxiv_connector.search(query=query.strip(), max_results=safe_max)
    output = []
    for d in docs:
        authors = d.metadata.get("authors", []) if d.metadata else []
        arxiv_id = d.metadata.get("arxiv_id", d.source_id.replace("arxiv:", "")) if d.metadata else d.source_id
        output.append(
            ArxivPaper(
                arxiv_id=arxiv_id,
                title=d.title,
                authors=authors,
                abstract=d.content,
                published_at=d.published_at.isoformat() if d.published_at else None,
                pdf_url=d.url,
            )
        )
    return output


@router.post("/arxiv/import", response_model=DocumentStatusResponse, status_code=status.HTTP_202_ACCEPTED)
async def import_arxiv_paper(
    payload: ArxivImportRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id

    # Verify collection ownership before importing or associating
    if payload.collection_id:
        col_check = await db.execute(
            select(Collection).where(Collection.id == payload.collection_id, Collection.user_id == user_id)
        )
        if not col_check.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Collection not found")

    source_identifier = f"arxiv:{payload.arxiv_id.strip()}"

    # Check duplicate within user's library by stable arXiv identifier first
    dup_by_id = await db.execute(
        select(Document).where(
            Document.owner_id == user_id,
            Document.source_identifier == source_identifier,
        )
    )
    existing_doc = dup_by_id.scalar_one_or_none()

    content_text = f"Title: {payload.title}\nAuthors: {', '.join(payload.authors)}\n\nAbstract:\n{payload.abstract}"
    abstract_hash = hashlib.sha256(content_text.encode("utf-8")).hexdigest()

    if not existing_doc:
        dup_by_hash = await db.execute(
            select(Document).where(Document.owner_id == user_id, Document.content_hash == abstract_hash)
        )
        existing_doc = dup_by_hash.scalar_one_or_none()

    if existing_doc:
        if payload.collection_id:
            assoc_stmt = select(CollectionDocument).where(
                CollectionDocument.collection_id == payload.collection_id,
                CollectionDocument.document_id == existing_doc.id,
            )
            if not (await db.execute(assoc_stmt)).scalar_one_or_none():
                db.add(CollectionDocument(collection_id=payload.collection_id, document_id=existing_doc.id))
                await db.commit()
        return DocumentStatusResponse(
            id=existing_doc.id,
            title=existing_doc.title,
            processing_status=existing_doc.processing_status,
            chunk_count=existing_doc.chunk_count,
            error_message=existing_doc.error_message,
            progress_pct=100 if existing_doc.processing_status == "ready" else 50,
            content_scope=_derive_content_scope(existing_doc),
        )

    # Attempt real full-PDF download from arXiv; honestly fall back to abstract-only if unavailable
    pdf_bytes: Optional[bytes] = None
    saved_path: Optional[str] = None
    if payload.fetch_full_pdf:
        max_bytes = max(1, settings.max_upload_size_mb) * 1024 * 1024
        pdf_bytes = await arxiv_connector.download_pdf(payload.arxiv_id, max_bytes=max_bytes)

    if pdf_bytes:
        from pathlib import Path

        content_hash = hashlib.sha256(pdf_bytes).hexdigest()
        # Check duplicate by PDF binary hash too
        dup_pdf = (
            await db.execute(
                select(Document).where(Document.owner_id == user_id, Document.content_hash == content_hash)
            )
        ).scalar_one_or_none()
        if dup_pdf:
            if payload.collection_id:
                assoc_stmt = select(CollectionDocument).where(
                    CollectionDocument.collection_id == payload.collection_id,
                    CollectionDocument.document_id == dup_pdf.id,
                )
                if not (await db.execute(assoc_stmt)).scalar_one_or_none():
                    db.add(CollectionDocument(collection_id=payload.collection_id, document_id=dup_pdf.id))
                    await db.commit()
            return DocumentStatusResponse(
                id=dup_pdf.id,
                title=dup_pdf.title,
                processing_status=dup_pdf.processing_status,
                chunk_count=dup_pdf.chunk_count,
                error_message=dup_pdf.error_message,
                progress_pct=100 if dup_pdf.processing_status == "ready" else 50,
                content_scope=_derive_content_scope(dup_pdf),
            )
        saved_path = storage.save_bytes(pdf_bytes, ".pdf")
        stored_filename = Path(saved_path).name
        content_scope = "full_text"
    else:
        if payload.fetch_full_pdf:
            logger.info("arxiv_import_fallback_abstract_only", arxiv_id=payload.arxiv_id)
        content_hash = abstract_hash
        content_scope = "abstract_only"

    authors_str = ", ".join(payload.authors)
    new_doc = Document(
        owner_id=user_id,
        title=payload.title,
        authors=authors_str,
        abstract=payload.abstract,
        source_type="arxiv",
        source_identifier=source_identifier,
        original_file_path=saved_path,
        content_hash=content_hash,
        processing_status="uploaded",
    )
    db.add(new_doc)
    await db.commit()
    await db.refresh(new_doc)

    if payload.collection_id:
        db.add(CollectionDocument(collection_id=payload.collection_id, document_id=new_doc.id))
        await db.commit()

    if pdf_bytes and saved_path:
        dispatch_ingestion(
            background_tasks=background_tasks,
            document_id=new_doc.id,
            file_bytes=pdf_bytes,
            filename=stored_filename,
            storage_path=saved_path,
        )
    else:
        dispatch_ingestion(
            background_tasks=background_tasks,
            document_id=new_doc.id,
            file_bytes=content_text.encode("utf-8"),
            filename=f"{new_doc.id.hex}.txt",
            inline_text=content_text,
        )

    return DocumentStatusResponse(
        id=new_doc.id,
        title=new_doc.title,
        processing_status="uploaded",
        chunk_count=0,
        error_message=None,
        progress_pct=15,
        content_scope=content_scope,
    )
