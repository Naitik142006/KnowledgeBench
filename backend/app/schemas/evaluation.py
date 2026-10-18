from pydantic import BaseModel, Field
from typing import Optional, Literal
from datetime import datetime
import uuid

class BenchmarkQuestion(BaseModel):
    id: str
    question: str
    category: str
    domain: str
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    reference_facts: list[str] = Field(default_factory=list)
    key_entities: list[str] = Field(default_factory=list)
    required_citations_min: int = 2

class EvaluationMetricScores(BaseModel):
    factual_correctness: float = Field(..., ge=0.0, le=100.0)
    answer_completeness: float = Field(..., ge=0.0, le=100.0)
    citation_precision: float = Field(..., ge=0.0, le=100.0)
    citation_coverage: float = Field(..., ge=0.0, le=100.0)
    retrieval_recall: float = Field(..., ge=0.0, le=100.0)
    hallucination_rate: float = Field(..., ge=0.0, le=100.0)
    composite_score: float = Field(..., ge=0.0, le=100.0)

class LLMJudgeVerdict(BaseModel):
    winner_pipeline: Literal["rag", "okf", "hybrid"]
    winner_score: int
    rationale: str
    pipeline_scores: dict[str, int]
    strengths: dict[str, list[str]]
    weaknesses: dict[str, list[str]]

class PipelineEvaluationSummary(BaseModel):
    pipeline_type: str
    pipeline_name: str
    win_rate: float
    avg_score: float
    avg_factual_correctness: float
    avg_citation_precision: float
    avg_hallucination_rate: float
    avg_latency_ms: float
    total_runs: int

class TrendPoint(BaseModel):
    label: str
    rag_score: float
    okf_score: float
    hybrid_score: float

class CategoryAccuracy(BaseModel):
    category: str
    rag: float
    okf: float
    hybrid: float

class DashboardStatsResponse(BaseModel):
    overall_win_rate: float
    avg_factual_score: float
    citation_accuracy: float
    total_evaluated_runs: int
    pipelines: list[PipelineEvaluationSummary]
    trend_history: list[TrendPoint]
    category_accuracies: list[CategoryAccuracy]
    winner_distribution: dict[str, int]
    last_updated: datetime = Field(default_factory=datetime.utcnow)

class RunBenchmarkPayload(BaseModel):
    dataset_name: Optional[str] = "seed_benchmark_v1"
    questions_count: Optional[int] = 5
