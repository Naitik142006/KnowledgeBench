import uuid
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, ConfigDict, Field

# ── Collections ───────────────────────────────────────────────────
class CollectionCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=256)
    description: Optional[str] = None

class CollectionUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=256)
    description: Optional[str] = None

class CollectionResponse(BaseModel):
    id: uuid.UUID
    name: str
    description: Optional[str] = None
    document_count: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

# ── Documents ─────────────────────────────────────────────────────
class DocumentResponse(BaseModel):
    id: uuid.UUID
    title: str
    authors: str = ""
    abstract: str = ""
    publication_year: Optional[int] = None
    source_type: str = "upload"
    source_identifier: Optional[str] = None
    content_scope: str = "full_text"  # "full_text" | "abstract_only"
    chunk_count: int = 0
    processing_status: str
    error_message: Optional[str] = None
    collection_ids: List[uuid.UUID] = []
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class DocumentStatusResponse(BaseModel):
    id: uuid.UUID
    title: str
    processing_status: str
    chunk_count: int = 0
    error_message: Optional[str] = None
    progress_pct: int = 0
    content_scope: str = "full_text"  # "full_text" | "abstract_only"

class DocumentDetailResponse(DocumentResponse):
    chunks_preview: List[dict] = []

