from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator


class AvailabilityBlockCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    block_type: Literal["available", "unavailable", "fixed_commitment"] = "unavailable"
    start_time: datetime
    end_time: datetime
    source: str = Field(default="manual", max_length=32)

    @model_validator(mode="after")
    def validate_window(self):
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be strictly after start_time")
        return self


class AvailabilityBlockOut(BaseModel):
    id: str
    user_id: str
    title: str
    block_type: str
    start_time: datetime
    end_time: datetime
    source: str

    model_config = {"from_attributes": True}


class TimeSlotOut(BaseModel):
    start_time: datetime
    end_time: datetime
    duration_minutes: int
    label: str | None = None


class ConflictOut(BaseModel):
    conflict_type: str  # overlap, insufficient_time, fixed_commitment_collision, past_deadline
    message: str
    involved_ids: list[str] = Field(default_factory=list)


class ScheduleTimelineItemOut(BaseModel):
    schedule_item_id: str
    occurrence_id: str
    task_id: str
    task_title: str
    category: str
    priority: str
    occurrence_status: str
    start_time: datetime
    end_time: datetime
    is_locked: bool
    source: str


class DayScheduleOut(BaseModel):
    date: str
    timezone: str
    workday_start: str
    workday_end: str
    items: list[ScheduleTimelineItemOut]
    availability_blocks: list[AvailabilityBlockOut]
    free_slots: list[TimeSlotOut]
    conflicts: list[ConflictOut]


class WeekScheduleOut(BaseModel):
    start_date: str
    end_date: str
    timezone: str
    days: list[DayScheduleOut]


class PlanScheduleRequest(BaseModel):
    target_date: date | None = None
    task_ids: list[str] | None = None
    include_unscheduled_only: bool = True
    respect_breaks: bool = True


class ProposedChange(BaseModel):
    action: Literal["schedule_task", "reschedule_occurrence"]
    task_id: str
    task_title: str
    occurrence_id: str | None = None
    previous_start: datetime | None = None
    previous_end: datetime | None = None
    proposed_start: datetime
    proposed_end: datetime
    priority: str = "medium"
    reason: str = ""


class ScheduleProposalOut(BaseModel):
    id: str
    user_id: str
    proposal_type: str
    target_date: str | None
    rationale: str
    proposed_changes: list[dict]
    conflicts: list[dict]
    status: str
    created_at: datetime
    approved_at: datetime | None = None
    rejected_at: datetime | None = None

    model_config = {"from_attributes": True}


class RescheduleOptionsRequest(BaseModel):
    preferred_date: date | None = None
    search_days: int = Field(default=3, ge=1, le=14)
    duration_minutes: int | None = Field(default=None, ge=5, le=720)
    create_proposal: bool = False
    reason: str | None = None


class RescheduleOptionsOut(BaseModel):
    occurrence_id: str
    task_id: str
    task_title: str
    duration_minutes: int
    candidate_slots: list[TimeSlotOut]
    conflicts: list[ConflictOut]
    proposal: ScheduleProposalOut | None = None
