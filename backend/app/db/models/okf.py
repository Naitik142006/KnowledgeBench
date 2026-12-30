import uuid
from datetime import datetime, timezone
from sqlalchemy import String, Text, ForeignKey, Float, Integer, Boolean, DateTime
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base
from app.db.compat import UniversalUUID, UniversalJSON, UniversalVector

def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class OKFBundle(Base):
    __tablename__ = "okf_bundles"

    id: Mapped[uuid.UUID] = mapped_column(UniversalUUID(), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    git_commit_sha: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

class OKFConcept(Base):
    __tablename__ = "okf_concepts"

    id: Mapped[uuid.UUID] = mapped_column(UniversalUUID(), primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID(), ForeignKey("documents.id", ondelete="CASCADE"), nullable=True, index=True
    )
    bundle_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID(), ForeignKey("okf_bundles.id", ondelete="CASCADE"), nullable=True, index=True
    )
    identifier: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    concept_type: Mapped[str] = mapped_column(String(64), default="entity", nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    markdown_content: Mapped[str] = mapped_column(Text, default="", nullable=False)
    key_facts: Mapped[list] = mapped_column(UniversalJSON(), default=list, nullable=False)
    limitations: Mapped[list] = mapped_column(UniversalJSON(), default=list, nullable=False)
    confidence_score: Mapped[float | None] = mapped_column(Float, default=None, nullable=True)
    provenance_sources: Mapped[list] = mapped_column(UniversalJSON(), default=list, nullable=False)
    source_chunk_ids: Mapped[list] = mapped_column(UniversalJSON(), default=list, nullable=False)
    embedding = mapped_column(UniversalVector(384), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    document = relationship("Document", back_populates="concepts")
    outgoing_relations = relationship("OKFRelation", foreign_keys="OKFRelation.source_concept_id", back_populates="source_concept", cascade="all, delete-orphan")
    incoming_relations = relationship("OKFRelation", foreign_keys="OKFRelation.target_concept_id", back_populates="target_concept", cascade="all, delete-orphan")

class OKFRelation(Base):
    __tablename__ = "okf_relations"

    id: Mapped[uuid.UUID] = mapped_column(UniversalUUID(), primary_key=True, default=uuid.uuid4)
    bundle_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID(), ForeignKey("okf_bundles.id", ondelete="CASCADE"), nullable=True, index=True
    )
    source_concept_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID(), ForeignKey("okf_concepts.id", ondelete="CASCADE"), nullable=True, index=True
    )
    target_concept_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID(), ForeignKey("okf_concepts.id", ondelete="CASCADE"), nullable=True, index=True
    )
    source_identifier: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    target_identifier: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    relation_type: Mapped[str] = mapped_column(String(64), default="relates_to", nullable=False)
    weight: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    evidence_reference: Mapped[str | None] = mapped_column(Text, nullable=True)
    source_document_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID(), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True, index=True
    )
    target_document_id: Mapped[uuid.UUID | None] = mapped_column(
        UniversalUUID(), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True, index=True
    )
    evidence_chunk_ids: Mapped[list] = mapped_column(UniversalJSON(), default=list, nullable=False)
    validation_status: Mapped[str] = mapped_column(String(32), default="unvalidated", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    source_concept = relationship("OKFConcept", foreign_keys=[source_concept_id], back_populates="outgoing_relations")
    target_concept = relationship("OKFConcept", foreign_keys=[target_concept_id], back_populates="incoming_relations")
