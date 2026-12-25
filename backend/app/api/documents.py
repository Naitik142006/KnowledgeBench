import os
import uuid
import hashlib
from pathlib import Path
from typing import List, Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, BackgroundTasks, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import logger
from app.db.database import get_db
from app.db.models.user import User, Workspace
from app.db.models.library import Document, Collection, CollectionDocument, DocumentChunk
from app.schemas.library import DocumentResponse, DocumentStatusResponse
from app.services.ingestion.storage import get_storage_backend
from app.workers.dispatcher import dispatch_ingestion
from app.core.auth import get_current_user_and_workspace

router = APIRouter(prefix="/documents", tags=["Documents"])
storage = get_storage_backend()

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt"}


def _max_upload_bytes() -> int:
    return max(1, settings.max_upload_size_mb) * 1024 * 1024


def _validate_upload(filename: str, file_bytes: bytes) -> str:
    """Validates file extension, non-empty content, max size, and basic magic bytes."""
    if not filename:
        raise HTTPException(status_code=400, detail="Uploaded filename is missing.")

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext or 'unknown'}'. Allowed types: .pdf, .docx, .txt",
        )

    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    if len(file_bytes) > _max_upload_bytes():
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {settings.max_upload_size_mb} MB.",
        )

    # Lightweight header/signature checks
    if ext == ".pdf" and not file_bytes[:5] == b"%PDF-":
        raise HTTPException(status_code=400, detail="Invalid PDF file header.")
    if ext == ".docx" and not file_bytes[:4] == b"PK\x03\x04":
        raise HTTPException(status_code=400, detail="Invalid DOCX file header.")
    if ext == ".txt" and b"\x00" in file_bytes[:4096]:
        raise HTTPException(status_code=400, detail="Binary content is not allowed for .txt uploads.")

    return ext


async def _read_upload_limited(upload: UploadFile) -> bytes:
    """Reads upload in chunks while rejecting files larger than the configured cap."""
    max_bytes = _max_upload_bytes()
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(1024 * 1024)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File exceeds maximum allowed size of {settings.max_upload_size_mb} MB.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


async def _verify_collection_owner(
    collection_id: uuid.UUID,
    user_id: uuid.UUID,
    db: AsyncSession,
) -> Collection:
    res = await db.execute(
        select(Collection).where(Collection.id == collection_id, Collection.user_id == user_id)
    )
    col = res.scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found")
    return col


@router.post("/upload", response_model=DocumentStatusResponse, status_code=status.HTTP_202_ACCEPTED)
async def upload_document(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    collection_id: Optional[uuid.UUID] = Form(None),
    title: Optional[str] = Form(None),
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    if collection_id:
        await _verify_collection_owner(collection_id, user_id, db)

    original_filename = Path(file.filename or "").name
    file_bytes = await _read_upload_limited(file)
    ext = _validate_upload(original_filename, file_bytes)

    content_hash = hashlib.sha256(file_bytes).hexdigest()
    raw_stem = Path(original_filename).stem
    doc_title = (
        title.strip()[:255]
        if title and title.strip()
        else raw_stem.replace("_", " ").replace("-", " ").strip().title()[:255] or "Untitled Document"
    )

    # Check if duplicate in user's documents BEFORE writing another disk copy
    dup_stmt = select(Document).where(Document.owner_id == user_id, Document.content_hash == content_hash)
    dup_res = await db.execute(dup_stmt)
    existing_doc = dup_res.scalar_one_or_none()

    if existing_doc:
        if collection_id:
            assoc_stmt = select(CollectionDocument).where(
                CollectionDocument.collection_id == collection_id,
                CollectionDocument.document_id == existing_doc.id,
            )
            if not (await db.execute(assoc_stmt)).scalar_one_or_none():
                db.add(CollectionDocument(collection_id=collection_id, document_id=existing_doc.id))
                await db.commit()

        return DocumentStatusResponse(
            id=existing_doc.id,
            title=existing_doc.title,
            processing_status=existing_doc.processing_status,
            chunk_count=existing_doc.chunk_count,
            error_message=existing_doc.error_message,
            progress_pct=100 if existing_doc.processing_status == "ready" else 50,
        )

    # Save physical file via StorageBackend (UUID name, path-traversal safe)
    saved_path = storage.save_bytes(file_bytes, ext)
    stored_filename = Path(saved_path).name

    new_doc = Document(
        owner_id=user_id,
        title=doc_title,
        source_type="upload",
        original_file_path=saved_path,
        content_hash=content_hash,
        processing_status="uploaded",
    )
    db.add(new_doc)
    await db.commit()
    await db.refresh(new_doc)

    if collection_id:
        db.add(CollectionDocument(collection_id=collection_id, document_id=new_doc.id))
        await db.commit()

    dispatch_ingestion(
        background_tasks=background_tasks,
        document_id=new_doc.id,
        file_bytes=file_bytes,
        filename=stored_filename,
        storage_path=saved_path,
    )

    return DocumentStatusResponse(
        id=new_doc.id,
        title=new_doc.title,
        processing_status="uploaded",
        chunk_count=0,
        error_message=None,
        progress_pct=10,
    )


@router.get("", response_model=List[DocumentResponse])
async def list_documents(
    collection_id: Optional[uuid.UUID] = None,
    status_filter: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    query = select(Document).where(Document.owner_id == user_id)

    if collection_id:
        await _verify_collection_owner(collection_id, user_id, db)
        query = query.join(CollectionDocument, Document.id == CollectionDocument.document_id).where(
            CollectionDocument.collection_id == collection_id
        )

    if status_filter:
        query = query.where(Document.processing_status == status_filter)

    query = query.order_by(Document.created_at.desc())
    res = await db.execute(query)
    documents = res.scalars().all()

    output = []
    for d in documents:
        col_res = await db.execute(select(CollectionDocument.collection_id).where(CollectionDocument.document_id == d.id))
        c_ids = [row[0] for row in col_res.all()]
        output.append(
            DocumentResponse(
                id=d.id,
                title=d.title,
                authors=d.authors,
                abstract=d.abstract,
                publication_year=d.publication_year,
                source_type=d.source_type,
                source_identifier=d.source_identifier,
                content_scope=(
                    "abstract_only"
                    if d.source_type == "arxiv" and not (d.original_file_path or "").lower().endswith(".pdf")
                    else "full_text"
                ),
                chunk_count=d.chunk_count,
                processing_status=d.processing_status,
                error_message=d.error_message,
                collection_ids=c_ids,
                created_at=d.created_at,
            )
        )
    return output


@router.get("/{document_id}/status", response_model=DocumentStatusResponse)
async def get_document_status(
    document_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    stmt = select(Document).where(Document.id == document_id, Document.owner_id == user_id)
    res = await db.execute(stmt)
    doc = res.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    pct_map = {
        "uploaded": 15,
        "extracting_text": 30,
        "chunking": 50,
        "indexing_vectors": 70,
        "extracting_knowledge": 85,
        "ready": 100,
        "error": 0,
    }

    return DocumentStatusResponse(
        id=doc.id,
        title=doc.title,
        processing_status=doc.processing_status,
        chunk_count=doc.chunk_count,
        error_message=doc.error_message,
        progress_pct=pct_map.get(doc.processing_status, 0),
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(
    document_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    stmt = select(Document).where(Document.id == document_id, Document.owner_id == user_id)
    res = await db.execute(stmt)
    doc = res.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    if doc.original_file_path:
        storage.delete(doc.original_file_path)

    await db.delete(doc)
    await db.commit()


@router.post("/{document_id}/reprocess", response_model=DocumentStatusResponse)
async def reprocess_document(
    document_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    stmt = select(Document).where(Document.id == document_id, Document.owner_id == user_id)
    res = await db.execute(stmt)
    doc = res.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    if not doc.original_file_path or not storage.exists(doc.original_file_path):
        raise HTTPException(status_code=400, detail="Original document file not found on disk.")

    file_bytes = storage.read_bytes(doc.original_file_path)
    filename = Path(doc.original_file_path).name

    del_stmt = select(DocumentChunk).where(DocumentChunk.document_id == doc.id)
    old_chunks = (await db.execute(del_stmt)).scalars().all()
    for c in old_chunks:
        await db.delete(c)

    doc.processing_status = "uploaded"
    doc.error_message = None
    doc.chunk_count = 0
    await db.commit()

    dispatch_ingestion(
        background_tasks=background_tasks,
        document_id=doc.id,
        file_bytes=file_bytes,
        filename=filename,
        storage_path=doc.original_file_path,
    )

    return DocumentStatusResponse(
        id=doc.id,
        title=doc.title,
        processing_status="uploaded",
        chunk_count=0,
        error_message=None,
        progress_pct=10,
    )
