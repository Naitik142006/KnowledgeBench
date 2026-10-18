import asyncio
import uuid
from datetime import datetime, timezone
from sqlalchemy import select
from celery.utils.log import get_task_logger

from app.workers.celery_app import celery_app
from app.db.database import AsyncSessionLocal
from app.db.models.automation import Schedule
from app.services.automation.orchestrator import AutomationOrchestrator

logger = get_task_logger(__name__)

def run_async(coro):
    """Utility to run an async coroutine inside a synchronous Celery worker."""
    try:
        loop = asyncio.get_event_loop()
    except RuntimeError:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
    if loop.is_running():
        new_loop = asyncio.new_event_loop()
        return new_loop.run_until_complete(coro)
    return loop.run_until_complete(coro)

@celery_app.task(bind=True, max_retries=3, default_retry_delay=60)
def run_schedule_refresh_task(self, schedule_id_str: str):
    """
    Celery task that executes an automated source refresh, incremental indexing,
    and regression check for a single schedule.
    """
    logger.info(f"Starting Celery background refresh for schedule: {schedule_id_str}")
    schedule_id = uuid.UUID(schedule_id_str)

    async def _do_work():
        async with AsyncSessionLocal() as session:
            orchestrator = AutomationOrchestrator(session)
            job_run = await orchestrator.execute_schedule(schedule_id)
            return {
                "job_run_id": str(job_run.id),
                "status": job_run.status,
                "sources_checked": job_run.sources_checked,
                "sources_updated": job_run.sources_updated,
                "sources_skipped": job_run.sources_skipped,
                "concepts_extracted": job_run.concepts_extracted,
                "duration_ms": job_run.duration_ms,
            }

    try:
        result = run_async(_do_work())
        logger.info(f"Successfully completed schedule refresh: {result}")
        return result
    except Exception as exc:
        logger.error(f"Error in run_schedule_refresh_task: {exc}", exc_info=True)
        raise self.retry(exc=exc)

@celery_app.task
def check_and_run_due_schedules_task():
    """
    Periodic task triggered by Celery Beat: finds all active schedules
    whose next_run_at <= now, and enqueues run_schedule_refresh_task for each.
    """
    logger.info("Checking for due schedules...")

    async def _find_due():
        now = datetime.now(timezone.utc)
        async with AsyncSessionLocal() as session:
            stmt = select(Schedule.id).where(
                Schedule.is_active.is_(True),
                (Schedule.next_run_at <= now) | (Schedule.next_run_at.is_(None))
            )
            res = await session.execute(stmt)
            return [str(sid) for sid in res.scalars().all()]

    due_schedule_ids = run_async(_find_due())
    logger.info(f"Found {len(due_schedule_ids)} due schedules to run.")

    dispatched = []
    for sid in due_schedule_ids:
        run_schedule_refresh_task.delay(sid)
        dispatched.append(sid)

    return {"dispatched_schedules": dispatched, "count": len(dispatched)}
