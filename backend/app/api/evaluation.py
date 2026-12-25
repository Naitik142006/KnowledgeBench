import uuid
from typing import List, Optional, Tuple
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_user_and_workspace
from app.db.database import get_db
from app.db.models.library import Collection
from app.db.models.research import EvaluationRecord, ResearchSession
from app.db.models.user import User, Workspace
from app.services.evaluation.benchmark import BenchmarkCase, compare_rag_vs_okf

router = APIRouter(prefix="/evaluation", tags=["Evaluation"])


class BenchmarkCaseRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)
    relevant_document_ids: List[str] = Field(default_factory=list)


class BenchmarkRunRequest(BaseModel):
    cases: List[BenchmarkCaseRequest] = Field(..., min_length=1, max_length=25)
    collection_id: Optional[uuid.UUID] = None
    k: int = Field(default=5, ge=1, le=20)


@router.post("/benchmark")
async def run_retrieval_benchmark(
    payload: BenchmarkRunRequest,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    """Compares Standard Hybrid RAG vs Hybrid RAG + OKF on the same user documents and queries."""
    user_id = user_ws[0].id
    if payload.collection_id:
        col = (
            await db.execute(
                select(Collection).where(Collection.id == payload.collection_id, Collection.user_id == user_id)
            )
        ).scalar_one_or_none()
        if not col:
            raise HTTPException(status_code=404, detail="Collection not found")

    cases = [
        BenchmarkCase(question=c.question, relevant_document_ids=c.relevant_document_ids)
        for c in payload.cases
    ]
    return await compare_rag_vs_okf(
        cases=cases,
        user_id=user_id,
        db=db,
        collection_id=payload.collection_id,
        k=payload.k,
    )


@router.get("/records")
async def list_evaluation_records(
    limit: int = 50,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    """Lists real telemetry/evaluation records belonging to the authenticated user."""
    user_id = user_ws[0].id
    safe_limit = max(1, min(limit, 200))
    stmt = (
        select(EvaluationRecord)
        .join(ResearchSession, EvaluationRecord.session_id == ResearchSession.id)
        .where(ResearchSession.user_id == user_id)
        .order_by(EvaluationRecord.created_at.desc())
        .limit(safe_limit)
    )
    rows = (await db.execute(stmt)).scalars().all()
    return [
        {
            "id": str(r.id),
            "session_id": str(r.session_id) if r.session_id else None,
            "question": r.question,
            "factual_score": r.factual_score,
            "completeness_score": r.completeness_score,
            "citation_precision": r.citation_precision,
            "hallucination_rate": r.hallucination_rate,
            "okf_enriched": r.okf_enriched,
            "latency_ms": r.latency_ms,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
