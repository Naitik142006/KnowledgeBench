from app.schemas.common import PaginatedResponse, ErrorDetail, ErrorResponse, TimestampedModel
from app.schemas.automation import (
    ScheduleCreate,
    ScheduleUpdate,
    ScheduleResponse,
    JobRunResponse,
    ChangeAlertResponse,
    AutomationDashboardSummary,
)

__all__ = [
    "PaginatedResponse",
    "ErrorDetail",
    "ErrorResponse",
    "TimestampedModel",
    "ScheduleCreate",
    "ScheduleUpdate",
    "ScheduleResponse",
    "JobRunResponse",
    "ChangeAlertResponse",
    "AutomationDashboardSummary",
]

