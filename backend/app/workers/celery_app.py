from celery import Celery
from celery.schedules import crontab
from app.core.config import settings

celery_app = Celery(
    "knowledgebench",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
    include=["app.workers.tasks"]
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=600, # 10 minute hard timeout per task
    broker_connection_retry_on_startup=True,
    beat_schedule={
        "check-due-schedules-every-5-minutes": {
            "task": "app.workers.tasks.check_and_run_due_schedules_task",
            "schedule": 300.0, # Every 5 minutes
        },
    }
)
