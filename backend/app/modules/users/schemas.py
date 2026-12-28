import re
from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field, field_validator

HHMM_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class UserPreferenceOut(BaseModel):
    workday_start: str
    workday_end: str
    break_buffer_minutes: int
    quiet_hours_enabled: bool
    quiet_hours_start: str
    quiet_hours_end: str
    notifications_enabled: bool
    email_reminders_enabled: bool
    default_reminder_channel: str
    default_reminder_offset_minutes: int
    checkin_grace_minutes: int
    no_response_policy: str
    generic_lockscreen_notifications: bool
    expo_push_token: str | None = None

    model_config = {"from_attributes": True}


class UserProfileOut(BaseModel):
    id: str
    email: str
    display_name: str
    timezone: str
    created_at: datetime
    preferences: UserPreferenceOut

    model_config = {"from_attributes": True}


class UserProfileUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=120)
    timezone: str | None = Field(default=None, max_length=64)
    workday_start: str | None = None
    workday_end: str | None = None
    break_buffer_minutes: int | None = Field(default=None, ge=0, le=120)
    quiet_hours_enabled: bool | None = None
    quiet_hours_start: str | None = None
    quiet_hours_end: str | None = None
    notifications_enabled: bool | None = None
    email_reminders_enabled: bool | None = None
    default_reminder_channel: Literal["push", "local", "email", "both"] | None = None
    default_reminder_offset_minutes: int | None = Field(default=None, ge=0, le=1440)
    checkin_grace_minutes: int | None = Field(default=None, ge=5, le=720)
    no_response_policy: Literal["mark_no_response", "mark_missed"] | None = None
    generic_lockscreen_notifications: bool | None = None
    expo_push_token: str | None = Field(default=None, max_length=255)

    @field_validator("timezone")
    @classmethod
    def validate_timezone(cls, v: str | None) -> str | None:
        if v is None:
            return v
        try:
            ZoneInfo(v)
        except Exception as exc:
            raise ValueError(f"Invalid IANA timezone: {v}") from exc
        return v

    @field_validator("workday_start", "workday_end", "quiet_hours_start", "quiet_hours_end")
    @classmethod
    def validate_hhmm(cls, v: str | None) -> str | None:
        if v is None:
            return v
        if not HHMM_RE.match(v):
            raise ValueError("Time must be in HH:MM 24-hour format")
        return v
