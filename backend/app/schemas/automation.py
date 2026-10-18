from datetime import datetime
from uuid import UUID
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field, ConfigDict

class ScheduleCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    query: str = Field(..., min_length=3)
    sources: List[str] = Field(default_factory=lambda: ["brave", "arxiv", "wiki"])
    frequency: str = Field(default="weekly") # hourly, daily, weekly
    cron_expression: str = Field(default="0 9 * * 1")
    is_active: bool = True

class ScheduleUpdate(BaseModel):
    name: Optional[str] = None
    query: Optional[str] = None
    sources: Optional[List[str]] = None
    frequency: Optional[str] = None
    cron_expression: Optional[str] = None
    is_active: Optional[bool] = None

class ScheduleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    query: str
    sources: List[str]
    frequency: str
    cron_expression: str
    is_active: bool
    last_run_at: Optional[datetime] = None
    next_run_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

class JobRunResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    schedule_id: Optional[UUID] = None
    schedule_name: Optional[str] = None
    job_type: str
    status: str
    started_at: datetime
    completed_at: Optional[datetime] = None
    duration_ms: Optional[int] = None
    sources_checked: int = 0
    sources_updated: int = 0
    sources_skipped: int = 0
    concepts_extracted: int = 0
    error_message: Optional[str] = None
    run_metadata: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime

class ChangeAlertResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    job_run_id: UUID
    schedule_id: Optional[UUID] = None
    schedule_name: Optional[str] = None
    alert_type: str
    severity: str
    title: str
    description: str
    previous_score: Optional[float] = None
    new_score: Optional[float] = None
    score_delta: Optional[float] = None
    is_acknowledged: bool
    created_at: datetime


class AutomationDashboardSummary(BaseModel):
    total_schedules: int
    active_schedules: int
    total_job_runs: int
    successful_runs: int
    unacknowledged_alerts: int
    sources_refreshed_today: int
