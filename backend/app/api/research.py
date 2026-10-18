import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_db
from app.db.models.research import ResearchRequest, Source, Chunk
from app.services.research.orchestrator import run_research_pipeline
from app.schemas.research import (
    CreateResearchRequest,
    ResearchStatusResponse,
    SourceResponse,
    RAGAnswer,
)

router = APIRouter(prefix="/research", tags=["Research"])

@router.post("/", response_model=ResearchStatusResponse)
async def create_research(
    payload: CreateResearchRequest,
    db: AsyncSession = Depends(get_db),
):
    try:
        req, rag_answer, sources = await run_research_pipeline(
            question=payload.question,
            source_names=payload.sources,
            db=db,
        )

        source_responses = [
            SourceResponse(
                id=s.id,
                connector=s.connector,
                source_id=s.source_id,
                title=s.title,
                url=s.url,
                snippet=s.snippet,
                published_at=s.published_at,
            )
            for s in sources
        ]

        return ResearchStatusResponse(
            request_id=req.id,
            status=req.status,
            step=4,
            step_label="Complete",
            sources_count=len(source_responses),
            rag_answer=rag_answer,
            sources=source_responses,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/{request_id}/status", response_model=ResearchStatusResponse)
async def get_research_status(
    request_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    stmt = select(ResearchRequest).where(ResearchRequest.id == request_id)
    res = await db.execute(stmt)
    req = res.scalar_one_or_none()
    if not req:
        raise HTTPException(status_code=404, detail="Research request not found")

    sources_stmt = select(Source).where(Source.research_request_id == request_id)
    s_res = await db.execute(sources_stmt)
    sources = s_res.scalars().all()

    source_responses = [
        SourceResponse(
            id=s.id,
            connector=s.connector,
            source_id=s.source_id,
            title=s.title,
            url=s.url,
            snippet=s.snippet,
            published_at=s.published_at,
        )
        for s in sources
    ]

    return ResearchStatusResponse(
        request_id=req.id,
        status=req.status,
        step=4 if req.status == "completed" else 2,
        step_label="Complete" if req.status == "completed" else "Processing",
        sources_count=len(source_responses),
        sources=source_responses,
    )

@router.get("/history")
async def get_research_history(
    limit: int = 15,
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(ResearchRequest)
        .order_by(ResearchRequest.created_at.desc())
        .limit(limit)
    )
    res = await db.execute(stmt)
    records = res.scalars().all()

    return [
        {
            "id": r.id,
            "question": r.question,
            "status": r.status,
            "created_at": r.created_at,
        }
        for r in records
    ]
