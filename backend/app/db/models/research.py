import uuid
from datetime import datetime
from sqlalchemy import String, Text, DateTime, Integer, Float, Boolean, ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base
from app.db.compat import UniversalUUID, UniversalJSON

class ResearchSession(Base):
    __tablename__ = "research_sessions"

    id: Mapped[uuid.UUID] = mapped_column(UniversalUUID(), primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(UniversalUUID(), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    collection_id: Mapped[uuid.UUID | None] = mapped_column(UniversalUUID(), ForeignKey("collections.id", ondelete="SET NULL"), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(512), nullable=False)
    conversation_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    summary_message_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    collection = relationship("Collection", back_populates="sessions")
    messages: Mapped[list["ResearchMessage"]] = relationship(back_populates="session", cascade="all, delete-orphan", order_by="ResearchMessage.created_at")
    evaluations: Mapped[list["EvaluationRecord"]] = relationship(back_populates="session", cascade="all, delete-orphan")

class ResearchMessage(Base):
    __tablename__ = "research_messages"

    id: Mapped[uuid.UUID] = mapped_column(UniversalUUID(), primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(UniversalUUID(), ForeignKey("research_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False) # 'user' or 'assistant'
    content: Mapped[str] = mapped_column(Text, nullable=False)
    citations: Mapped[list] = mapped_column(UniversalJSON(), default=list, nullable=False)
    retrieval_metadata: Mapped[dict] = mapped_column(UniversalJSON(), default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    session: Mapped["ResearchSession"] = relationship(back_populates="messages")

class EvaluationRecord(Base):
    __tablename__ = "evaluation_records"

    id: Mapped[uuid.UUID] = mapped_column(UniversalUUID(), primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID | None] = mapped_column(UniversalUUID(), ForeignKey("research_sessions.id", ondelete="CASCADE"), nullable=True, index=True)
    question: Mapped[str] = mapped_column(Text, nullable=False)
    factual_score: Mapped[float | None] = mapped_column(Float, default=None, nullable=True)
    completeness_score: Mapped[float | None] = mapped_column(Float, default=None, nullable=True)
    citation_precision: Mapped[float | None] = mapped_column(Float, default=None, nullable=True)
    hallucination_rate: Mapped[float | None] = mapped_column(Float, default=None, nullable=True)
    okf_enriched: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    latency_ms: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    session: Mapped["ResearchSession"] = relationship(back_populates="evaluations")
