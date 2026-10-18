from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime
import uuid

from app.schemas.okf import PipelineAnswerResult, ConceptGraphResponse

class Citation(BaseModel):
    number: int
    source_id: str
    title: str
    url: str
    snippet: str

class TokenUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    estimated_cost_usd: float = 0.0

class RAGAnswer(BaseModel):
    answer: str
    citations: list[Citation] = []
    token_usage: TokenUsage = Field(default_factory=TokenUsage)
    latency_ms: float = 0.0
    model: str = "qwen/qwen3.8-27b"
    score: int = 78

class CreateResearchRequest(BaseModel):
    question: str
    sources: list[str] = ["web", "arxiv", "wikimedia"]
    time_range: Optional[str] = "Last 1 year"

class SourceResponse(BaseModel):
    id: uuid.UUID
    connector: str
    source_id: str
    title: str
    url: str
    snippet: str
    published_at: Optional[datetime] = None

class ResearchStatusResponse(BaseModel):
    request_id: uuid.UUID
    status: str
    step: int
    step_label: str
    sources_count: int = 0
    rag_answer: Optional[RAGAnswer] = None
    okf_answer: Optional[PipelineAnswerResult] = None
    hybrid_answer: Optional[PipelineAnswerResult] = None
    winner_pipeline: str = "hybrid"
    sources: list[SourceResponse] = []
    concept_graph: Optional[ConceptGraphResponse] = None
    git_commit_sha: Optional[str] = None
