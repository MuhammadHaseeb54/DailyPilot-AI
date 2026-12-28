from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

ReminderType = Literal["pre_start", "start", "followup_checkin", "custom"]
ReminderChannel = Literal["push", "local", "email", "both"]


class ReminderCreate(BaseModel):
    occurrence_id: str
    reminder_type: ReminderType = "pre_start"
    offset_minutes: int = Field(default=15, ge=0, le=1440)
    channel: ReminderChannel = "both"


class ReminderUpdate(BaseModel):
    offset_minutes: int | None = Field(default=None, ge=0, le=1440)
    reminder_type: ReminderType | None = None
    channel: ReminderChannel | None = None
    is_active: bool | None = None


class SnoozeRequest(BaseModel):
    snooze_minutes: int = Field(default=10, ge=1, le=240)


class NotificationJobOut(BaseModel):
    id: str
    reminder_rule_id: str
    occurrence_id: str
    idempotency_key: str
    scheduled_for: datetime
    status: str
    attempts: int
    max_attempts: int
    provider_message_id: str | None = None
    last_error: str | None = None
    payload: dict = Field(default_factory=dict)
    sent_at: datetime | None = None

    model_config = {"from_attributes": True}


class TestEmailReminderOut(BaseModel):
    success: bool
    mode: str
    recipient_email: str
    provider_message_id: str | None = None
    message: str


class ReminderOut(BaseModel):
    id: str
    user_id: str
    occurrence_id: str
    reminder_type: str
    offset_minutes: int
    channel: str
    is_active: bool
    created_at: datetime
    jobs: list[NotificationJobOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}
