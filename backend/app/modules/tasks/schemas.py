from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, model_validator

TaskPriority = Literal["low", "medium", "high", "urgent"]
TaskStatus = Literal[
    "planned",
    "in_progress",
    "completed",
    "partially_completed",
    "missed",
    "skipped",
    "cancelled",
]
RecurrenceFrequency = Literal["daily", "weekly", "custom"]


class RecurrenceRuleIn(BaseModel):
    frequency: RecurrenceFrequency
    interval: int = Field(default=1, ge=1, le=365)
    days_of_week: list[int] | None = Field(default=None)
    start_date: datetime | None = None
    end_date: datetime | None = None
    max_occurrences: int | None = Field(default=14, ge=1, le=90)

    @model_validator(mode="after")
    def validate_days(self):
        if self.days_of_week is not None:
            for d in self.days_of_week:
                if d < 0 or d > 6:
                    raise ValueError("days_of_week values must be between 0 (Mon) and 6 (Sun)")
        if self.end_date and self.start_date and self.end_date < self.start_date:
            raise ValueError("recurrence end_date must be after start_date")
        return self


class RecurrenceRuleOut(BaseModel):
    id: str
    frequency: str
    interval: int
    days_of_week: list[int] | None
    start_date: datetime
    end_date: datetime | None
    max_occurrences: int | None
    timezone: str

    model_config = {"from_attributes": True}


class OccurrenceOut(BaseModel):
    id: str
    task_id: str
    occurrence_key: str
    scheduled_start: datetime
    scheduled_end: datetime
    occurrence_status: str
    is_fixed: bool
    task_title: str | None = None
    task_priority: str | None = None
    task_category: str | None = None

    model_config = {"from_attributes": True}


class TaskCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    category: str = Field(default="General", min_length=1, max_length=64)
    priority: TaskPriority = "medium"
    estimated_minutes: int = Field(default=30, ge=5, le=720)
    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None
    due_at: datetime | None = None
    is_fixed: bool = False
    notes: str | None = Field(default=None, max_length=4000)
    recurrence: RecurrenceRuleIn | None = None
    create_default_reminder: bool = False
    reminder_offset_minutes: int | None = Field(default=None, ge=0, le=1440)
    reminder_channel: Literal["push", "local", "email", "both"] | None = None

    @model_validator(mode="after")
    def validate_times(self):
        if self.scheduled_start and self.scheduled_end:
            if self.scheduled_end <= self.scheduled_start:
                raise ValueError("scheduled_end must be strictly after scheduled_start (BR-02)")
        return self


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    category: str | None = Field(default=None, min_length=1, max_length=64)
    priority: TaskPriority | None = None
    status: TaskStatus | None = None
    estimated_minutes: int | None = Field(default=None, ge=5, le=720)
    scheduled_start: datetime | None = None
    scheduled_end: datetime | None = None
    due_at: datetime | None = None
    is_fixed: bool | None = None
    notes: str | None = Field(default=None, max_length=4000)
    is_archived: bool | None = None
    update_scope: Literal["single", "all_future"] = "all_future"
    occurrence_id: str | None = None

    @model_validator(mode="after")
    def validate_times(self):
        if self.scheduled_start and self.scheduled_end:
            if self.scheduled_end <= self.scheduled_start:
                raise ValueError("scheduled_end must be strictly after scheduled_start (BR-02)")
        return self


class TaskOut(BaseModel):
    id: str
    user_id: str
    title: str
    description: str | None
    category: str
    priority: str
    status: str
    estimated_minutes: int
    scheduled_start: datetime | None
    scheduled_end: datetime | None
    due_at: datetime | None
    is_fixed: bool
    notes: str | None
    is_archived: bool
    created_at: datetime
    updated_at: datetime
    recurrence_rule: RecurrenceRuleOut | None = None
    occurrences: list[OccurrenceOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}
