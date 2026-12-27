from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

CheckInOutcome = Literal["completed", "partially_completed", "missed", "skipped"]

REASON_CODES = {
    "unexpected_commitment",
    "underestimated_duration",
    "low_energy_fatigue",
    "distraction_procrastination",
    "blocked_dependency",
    "schedule_conflict",
    "forgot_or_missed_reminder",
    "other",
}


class CheckInCreate(BaseModel):
    outcome: CheckInOutcome
    reason_code: str | None = Field(default=None, max_length=64)
    note: str | None = Field(default=None, max_length=2000)
    completion_percent: int | None = Field(default=None, ge=0, le=100)
    request_reschedule: bool = False


class EvidenceFileOut(BaseModel):
    id: str
    check_in_id: str
    filename: str
    content_type: str
    size_bytes: int
    sha256_checksum: str
    uploaded_at: datetime

    model_config = {"from_attributes": True}


class CheckInOut(BaseModel):
    id: str
    user_id: str
    occurrence_id: str
    task_id: str | None = None
    task_title: str | None = None
    outcome: str
    reason_code: str | None
    note: str | None
    completion_percent: int
    verification_level: str
    reported_at: datetime
    evidence_files: list[EvidenceFileOut] = Field(default_factory=list)
    reschedule_proposal: dict | None = None

    model_config = {"from_attributes": True}
