from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.database.models import (
    AvailabilityBlock,
    CalendarConnection,
    CheckIn,
    ReminderRule,
    ScheduleProposal,
    Task,
    TaskOccurrence,
    User,
    UserPreference,
)
from app.modules.users.schemas import UserPreferenceOut, UserProfileOut, UserProfileUpdate


def get_or_create_preferences(db: Session, user: User) -> UserPreference:
    prefs = db.scalar(select(UserPreference).where(UserPreference.user_id == user.id))
    if prefs is None:
        prefs = UserPreference(user_id=user.id)
        db.add(prefs)
        db.commit()
        db.refresh(prefs)
    return prefs


def build_profile_out(db: Session, user: User) -> UserProfileOut:
    prefs = get_or_create_preferences(db, user)
    return UserProfileOut(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        timezone=user.timezone,
        created_at=user.created_at,
        preferences=UserPreferenceOut.model_validate(prefs),
    )


def update_user_profile(
    db: Session,
    user: User,
    payload: UserProfileUpdate,
    *,
    on_timezone_change=None,
) -> UserProfileOut:
    prefs = get_or_create_preferences(db, user)
    old_timezone = user.timezone
    changed_fields: list[str] = []

    if payload.display_name is not None:
        user.display_name = payload.display_name.strip()
        changed_fields.append("display_name")
    if payload.timezone is not None and payload.timezone != user.timezone:
        user.timezone = payload.timezone
        changed_fields.append("timezone")

    pref_fields = [
        "workday_start",
        "workday_end",
        "break_buffer_minutes",
        "quiet_hours_enabled",
        "quiet_hours_start",
        "quiet_hours_end",
        "notifications_enabled",
        "email_reminders_enabled",
        "default_reminder_channel",
        "default_reminder_offset_minutes",
        "checkin_grace_minutes",
        "no_response_policy",
        "generic_lockscreen_notifications",
        "expo_push_token",
    ]
    for field in pref_fields:
        val = getattr(payload, field)
        if val is not None:
            setattr(prefs, field, val)
            changed_fields.append(field)

    recalculated_jobs = 0
    if payload.timezone is not None and payload.timezone != old_timezone and on_timezone_change:
        recalculated_jobs = on_timezone_change(db, user, old_timezone, payload.timezone)

    record_audit_event(
        db,
        user_id=user.id,
        event_type="user.profile_updated",
        entity_type="user",
        entity_id=user.id,
        metadata={
            "changed_fields": changed_fields,
            "recalculated_reminder_jobs": recalculated_jobs,
        },
    )
    db.commit()
    db.refresh(user)
    db.refresh(prefs)
    return build_profile_out(db, user)


def export_user_data(db: Session, user: User) -> dict[str, Any]:
    prefs = get_or_create_preferences(db, user)
    tasks = db.scalars(select(Task).where(Task.user_id == user.id)).all()
    occurrences = db.scalars(
        select(TaskOccurrence).where(TaskOccurrence.user_id == user.id)
    ).all()
    availability = db.scalars(
        select(AvailabilityBlock).where(AvailabilityBlock.user_id == user.id)
    ).all()
    proposals = db.scalars(
        select(ScheduleProposal).where(ScheduleProposal.user_id == user.id)
    ).all()
    reminders = db.scalars(select(ReminderRule).where(ReminderRule.user_id == user.id)).all()
    check_ins = db.scalars(select(CheckIn).where(CheckIn.user_id == user.id)).all()
    calendars = db.scalars(
        select(CalendarConnection).where(CalendarConnection.user_id == user.id)
    ).all()

    record_audit_event(
        db,
        user_id=user.id,
        event_type="user.data_exported",
        entity_type="user",
        entity_id=user.id,
    )
    db.commit()

    return {
        "user": {
            "id": user.id,
            "email": user.email,
            "display_name": user.display_name,
            "timezone": user.timezone,
            "created_at": user.created_at.isoformat(),
        },
        "preferences": UserPreferenceOut.model_validate(prefs).model_dump(),
        "tasks": [
            {
                "id": t.id,
                "title": t.title,
                "description": t.description,
                "category": t.category,
                "priority": t.priority,
                "status": t.status,
                "estimated_minutes": t.estimated_minutes,
                "due_at": t.due_at.isoformat() if t.due_at else None,
                "is_fixed": t.is_fixed,
                "is_archived": t.is_archived,
            }
            for t in tasks
        ],
        "occurrences": [
            {
                "id": o.id,
                "task_id": o.task_id,
                "scheduled_start": o.scheduled_start.isoformat(),
                "scheduled_end": o.scheduled_end.isoformat(),
                "occurrence_status": o.occurrence_status,
            }
            for o in occurrences
        ],
        "availability_blocks": [
            {
                "id": b.id,
                "title": b.title,
                "block_type": b.block_type,
                "start_time": b.start_time.isoformat(),
                "end_time": b.end_time.isoformat(),
            }
            for b in availability
        ],
        "schedule_proposals": [
            {
                "id": p.id,
                "proposal_type": p.proposal_type,
                "status": p.status,
                "rationale": p.rationale,
                "proposed_changes": p.proposed_changes,
            }
            for p in proposals
        ],
        "reminders": [
            {
                "id": r.id,
                "occurrence_id": r.occurrence_id,
                "reminder_type": r.reminder_type,
                "offset_minutes": r.offset_minutes,
                "is_active": r.is_active,
            }
            for r in reminders
        ],
        "check_ins": [
            {
                "id": c.id,
                "occurrence_id": c.occurrence_id,
                "outcome": c.outcome,
                "reason_code": c.reason_code,
                "note": c.note,
                "verification_level": c.verification_level,
                "reported_at": c.reported_at.isoformat(),
            }
            for c in check_ins
        ],
        "calendar_connections": [
            {
                "id": cal.id,
                "provider": cal.provider,
                "external_account_email": cal.external_account_email,
                "status": cal.status,
                "last_synced_at": cal.last_synced_at.isoformat() if cal.last_synced_at else None,
            }
            for cal in calendars
        ],
    }


def delete_user_account(db: Session, user: User) -> None:
    record_audit_event(
        db,
        user_id=None,
        event_type="user.deleted",
        entity_type="user",
        entity_id=user.id,
        metadata={"deleted_user_id": user.id},
    )
    db.delete(user)
    db.commit()
