import uuid
from typing import List, Optional
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc, func

from app.db.database import get_db, AsyncSessionLocal
from app.db.models.automation import Schedule, JobRun, ChangeAlert
from app.schemas.automation import (
    ScheduleCreate,
    ScheduleUpdate,
    ScheduleResponse,
    JobRunResponse,
    ChangeAlertResponse,
    AutomationDashboardSummary,
)
from app.services.automation.orchestrator import AutomationOrchestrator, compute_next_run
from app.core.logging import get_logger

logger = get_logger("api.automation")
router = APIRouter(prefix="/automation", tags=["Automation"])

DEFAULT_SCHEDULES = [
    {
        "name": "AI Agents - Weekly Update",
        "query": "Autonomous AI Agents memory architectures and multi-agent coordination",
        "sources": ["brave", "arxiv", "wiki"],
        "frequency": "weekly",
        "cron_expression": "0 9 * * 1",
    },
    {
        "name": "LLM Safety & Alignment Research",
        "query": "Constitutional AI, RLHF, and automated hallucination mitigations in LLMs",
        "sources": ["arxiv", "wiki"],
        "frequency": "weekly",
        "cron_expression": "0 6 * * 3",
    },
    {
        "name": "Multimodal AI Advances",
        "query": "Vision-language models, spatial reasoning, and frontier multimodal architectures",
        "sources": ["brave", "arxiv", "wiki"],
        "frequency": "weekly",
        "cron_expression": "0 8 * * 4",
    },
    {
        "name": "New arXiv Papers (AI)",
        "query": "Recent breakthroughs in transformer inference and state-space models",
        "sources": ["arxiv"],
        "frequency": "daily",
        "cron_expression": "0 7 * * *",
    },
    {
        "name": "Evaluate Knowledge Base",
        "query": "Knowledge graph verification and neuro-symbolic factual retrieval",
        "sources": ["brave", "wiki"],
        "frequency": "weekly",
        "cron_expression": "0 10 * * 0",
    },
]

async def seed_default_schedules_if_empty(db: AsyncSession):
    stmt = select(func.count(Schedule.id))
    count = (await db.execute(stmt)).scalar_one()
    if count == 0:
        logger.info("Seeding default schedules for Automation Center...")
        now = datetime.now(timezone.utc)
        for data in DEFAULT_SCHEDULES:
            sch = Schedule(
                name=data["name"],
                query=data["query"],
                sources=data["sources"],
                frequency=data["frequency"],
                cron_expression=data["cron_expression"],
                is_active=True,
                last_run_at=now - timedelta(days=2),
                next_run_at=compute_next_run(data["frequency"]),
            )
            db.add(sch)
        await db.commit()

@router.get("/summary", response_model=AutomationDashboardSummary)
async def get_automation_summary(db: AsyncSession = Depends(get_db)):
    await seed_default_schedules_if_empty(db)
    
    total_sch = (await db.execute(select(func.count(Schedule.id)))).scalar_one()
    active_sch = (await db.execute(select(func.count(Schedule.id)).where(Schedule.is_active.is_(True)))).scalar_one()
    total_runs = (await db.execute(select(func.count(JobRun.id)))).scalar_one()
    success_runs = (await db.execute(select(func.count(JobRun.id)).where(JobRun.status == "completed"))).scalar_one()
    unack_alerts = (await db.execute(select(func.count(ChangeAlert.id)).where(ChangeAlert.is_acknowledged.is_(False)))).scalar_one()

    # Sources updated today
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    updated_today = (
        await db.execute(
            select(func.coalesce(func.sum(JobRun.sources_updated), 0))
            .where(JobRun.completed_at >= today_start)
        )
    ).scalar_one()

    return AutomationDashboardSummary(
        total_schedules=total_sch,
        active_schedules=active_sch,
        total_job_runs=total_runs,
        successful_runs=success_runs,
        unacknowledged_alerts=unack_alerts,
        sources_refreshed_today=int(updated_today),
    )

@router.get("/schedules", response_model=List[ScheduleResponse])
async def list_schedules(db: AsyncSession = Depends(get_db)):
    await seed_default_schedules_if_empty(db)
    stmt = select(Schedule).order_by(desc(Schedule.created_at))
    res = await db.execute(stmt)
    return res.scalars().all()

@router.post("/schedules", response_model=ScheduleResponse)
async def create_schedule(payload: ScheduleCreate, db: AsyncSession = Depends(get_db)):
    sch = Schedule(
        name=payload.name,
        query=payload.query,
        sources=payload.sources,
        frequency=payload.frequency,
        cron_expression=payload.cron_expression,
        is_active=payload.is_active,
        next_run_at=compute_next_run(payload.frequency),
    )
    db.add(sch)
    await db.commit()
    await db.refresh(sch)
    return sch

@router.get("/schedules/{schedule_id}", response_model=ScheduleResponse)
async def get_schedule(schedule_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    stmt = select(Schedule).where(Schedule.id == schedule_id)
    res = await db.execute(stmt)
    sch = res.scalar_one_or_none()
    if not sch:
        raise HTTPException(status_code=404, detail="Schedule not found")
    return sch

@router.put("/schedules/{schedule_id}", response_model=ScheduleResponse)
async def update_schedule(
    schedule_id: uuid.UUID,
    payload: ScheduleUpdate,
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Schedule).where(Schedule.id == schedule_id)
    res = await db.execute(stmt)
    sch = res.scalar_one_or_none()
    if not sch:
        raise HTTPException(status_code=404, detail="Schedule not found")

    if payload.name is not None:
        sch.name = payload.name
    if payload.query is not None:
        sch.query = payload.query
    if payload.sources is not None:
        sch.sources = payload.sources
    if payload.frequency is not None:
        sch.frequency = payload.frequency
        sch.next_run_at = compute_next_run(payload.frequency)
    if payload.cron_expression is not None:
        sch.cron_expression = payload.cron_expression
    if payload.is_active is not None:
        sch.is_active = payload.is_active

    await db.commit()
    await db.refresh(sch)
    return sch

@router.delete("/schedules/{schedule_id}")
async def delete_schedule(schedule_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    stmt = select(Schedule).where(Schedule.id == schedule_id)
    res = await db.execute(stmt)
    sch = res.scalar_one_or_none()
    if not sch:
        raise HTTPException(status_code=404, detail="Schedule not found")

    await db.delete(sch)
    await db.commit()
    return {"message": "Schedule deleted successfully"}

async def _run_schedule_in_background(schedule_id: uuid.UUID):
    """Background task runner for executing a schedule."""
    async with AsyncSessionLocal() as session:
        orchestrator = AutomationOrchestrator(session)
        await orchestrator.execute_schedule(schedule_id)

@router.post("/schedules/{schedule_id}/run-now", response_model=JobRunResponse)
async def run_schedule_now(
    schedule_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db)
):
    stmt = select(Schedule).where(Schedule.id == schedule_id)
    res = await db.execute(stmt)
    sch = res.scalar_one_or_none()
    if not sch:
        raise HTTPException(status_code=404, detail="Schedule not found")

    # Try dispatching via Celery first if broker is up
    celery_dispatched = False
    try:
        from app.workers.tasks import run_schedule_refresh_task
        task_res = run_schedule_refresh_task.apply_async(args=[str(schedule_id)], timeout=2.0)
        celery_dispatched = True
        logger.info(f"Dispatched schedule {schedule_id} to Celery task: {task_res.id}")
    except Exception as e:
        logger.info(f"Celery dispatch skipped/unavailable ({e}), using FastAPI background tasks fallback.")

    if not celery_dispatched:
        # Fallback to FastAPI BackgroundTasks for local execution without Redis
        background_tasks.add_task(_run_schedule_in_background, schedule_id)

    # Create immediate pending JobRun so UI reflects execution state right away
    job_run = JobRun(
        schedule_id=sch.id,
        job_type="source_refresh",
        status="running",
        started_at=datetime.now(timezone.utc),
    )
    db.add(job_run)
    await db.commit()
    await db.refresh(job_run)

    return JobRunResponse(
        id=job_run.id,
        schedule_id=sch.id,
        schedule_name=sch.name,
        job_type=job_run.job_type,
        status=job_run.status,
        started_at=job_run.started_at,
        created_at=job_run.created_at,
        sources_checked=0,
        sources_updated=0,
        sources_skipped=0,
        concepts_extracted=0,
        run_metadata={},
    )

@router.get("/job-runs", response_model=List[JobRunResponse])
async def list_job_runs(limit: int = 20, db: AsyncSession = Depends(get_db)):
    stmt = select(JobRun, Schedule.name).outerjoin(Schedule, JobRun.schedule_id == Schedule.id).order_by(desc(JobRun.started_at)).limit(limit)
    res = await db.execute(stmt)
    items = []
    for job, s_name in res.all():
        resp = JobRunResponse.model_validate(job)
        resp.schedule_name = s_name or "Manual Run"
        items.append(resp)
    return items

@router.get("/alerts", response_model=List[ChangeAlertResponse])
async def list_alerts(limit: int = 30, db: AsyncSession = Depends(get_db)):
    stmt = select(ChangeAlert, Schedule.name).outerjoin(Schedule, ChangeAlert.schedule_id == Schedule.id).order_by(desc(ChangeAlert.created_at)).limit(limit)
    res = await db.execute(stmt)
    items = []
    for alert, s_name in res.all():
        resp = ChangeAlertResponse.model_validate(alert)
        resp.schedule_name = s_name or "Ad-hoc Run"
        items.append(resp)
    return items

@router.post("/alerts/{alert_id}/ack")
async def acknowledge_alert(alert_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    stmt = select(ChangeAlert).where(ChangeAlert.id == alert_id)
    res = await db.execute(stmt)
    alert = res.scalar_one_or_none()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    alert.is_acknowledged = True
    await db.commit()
    return {"message": "Alert acknowledged"}
