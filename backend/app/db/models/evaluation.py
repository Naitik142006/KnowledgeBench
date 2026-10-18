import uuid
from datetime import datetime
from sqlalchemy import String, Text, ForeignKey, Float, Integer, Boolean, DateTime
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base

class BenchmarkDataset(Base):
    __tablename__ = "benchmark_datasets"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=True)
    question_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    questions: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    runs: Mapped[list["BenchmarkRun"]] = relationship("BenchmarkRun", back_populates="dataset", cascade="all, delete-orphan")

class BenchmarkRun(Base):
    __tablename__ = "benchmark_runs"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    dataset_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("benchmark_datasets.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(String(50), default="running", nullable=False)
    total_questions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    summary_stats: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    completed_at: Mapped[datetime] = mapped_column(DateTime, nullable=True)

    dataset: Mapped["BenchmarkDataset"] = relationship("BenchmarkDataset", back_populates="runs")
    evaluations: Mapped[list["EvaluationResult"]] = relationship("EvaluationResult", back_populates="benchmark_run", cascade="all, delete-orphan")

class EvaluationResult(Base):
    __tablename__ = "evaluation_results"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    benchmark_run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("benchmark_runs.id", ondelete="CASCADE"), nullable=True, index=True
    )
    research_request_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("research_requests.id", ondelete="CASCADE"), nullable=True, index=True
    )
    question: Mapped[str] = mapped_column(Text, nullable=False)
    pipeline_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)  # rag, okf, hybrid
    factual_score: Mapped[float] = mapped_column(Float, default=70.0, nullable=False)
    completeness_score: Mapped[float] = mapped_column(Float, default=70.0, nullable=False)
    citation_precision: Mapped[float] = mapped_column(Float, default=70.0, nullable=False)
    hallucination_rate: Mapped[float] = mapped_column(Float, default=10.0, nullable=False)
    composite_score: Mapped[float] = mapped_column(Float, default=75.0, nullable=False)
    latency_ms: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    winner: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    judge_rationale: Mapped[str] = mapped_column(Text, nullable=True)
    metrics_breakdown: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

    benchmark_run: Mapped["BenchmarkRun"] = relationship("BenchmarkRun", back_populates="evaluations")
