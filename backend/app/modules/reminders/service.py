from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import status
from sqlalchemy import and_, select
from sqlalchemy.orm import Session, selectinload

from app.core.audit import record_audit_event
from app.core.exceptions import AppError
from app.database.models import NotificationJob, ReminderRule, TaskOccurrence, User, UserPreference
from app.modules.reminders.push_adapter import get_push_adapter
from app.modules.reminders.schemas import (
    NotificationJobOut,
    ReminderCreate,
    ReminderOut,
    ReminderUpdate,
    SnoozeRequest,
)
from app.modules.users.service import get_or_create_preferences


def _parse_hhmm(hhmm: str) -> time:
    h, m = hhmm.split(":")
    return time(hour=int(h), minute=int(m))


def adjust_for_quiet_hours(
    target_utc: datetime,
    prefs: UserPreference,
    tz_name: str,
) -> tuple[datetime, bool]:
    """Defer reminder time if it falls inside user quiet hours (BR-10)."""
    if not prefs.quiet_hours_enabled:
        return target_utc, False

    tz = ZoneInfo(tz_name or "UTC")
    local_dt = target_utc.astimezone(tz)
    q_start = _parse_hhmm(prefs.quiet_hours_start)
    q_end = _parse_hhmm(prefs.quiet_hours_end)
    cur_t = local_dt.time()

    in_quiet = False
    if q_start < q_end:
        in_quiet = q_start <= cur_t < q_end
        if in_quiet:
            deferred_local = datetime.combine(local_dt.date(), q_end, tzinfo=tz)
    else:
        # Overnight quiet hours e.g. 22:00 -> 07:00
        in_quiet = cur_t >= q_start or cur_t < q_end
        if in_quiet:
            if cur_t >= q_start:
                deferred_local = datetime.combine(local_dt.date() + timedelta(days=1), q_end, tzinfo=tz)
            else:
                deferred_local = datetime.combine(local_dt.date(), q_end, tzinfo=tz)

    if in_quiet:
        return deferred_local.astimezone(timezone.utc), True
    return target_utc, False


def _compute_reminder_time(occ: TaskOccurrence, reminder_type: str, offset_minutes: int) -> datetime:
    if reminder_type == "followup_checkin":
        return occ.scheduled_end + timedelta(minutes=offset_minutes)
    if reminder_type == "start":
        return occ.scheduled_start
    return occ.scheduled_start - timedelta(minutes=offset_minutes)


def _build_notification_payload(
    user: User, prefs: UserPreference, occ: TaskOccurrence, reminder_type: str
) -> dict:
    task_title = occ.task.title if occ.task else "Scheduled task"
    if reminder_type == "followup_checkin":
        title = "DayPilot AI — Task Check-in"
        body = (
            "A scheduled task window has ended. Confirm whether you completed it."
            if prefs.generic_lockscreen_notifications
            else f"Your session '{task_title}' has ended. Were you able to complete it?"
        )
    else:
        title = "DayPilot AI — Upcoming Task"
        body = (
            "You have an upcoming scheduled task in DayPilot AI."
            if prefs.generic_lockscreen_notifications
            else f"Upcoming: '{task_title}' starts soon."
        )
    return {
        "title": title,
        "body": body,
        "occurrence_id": occ.id,
        "task_id": occ.task_id,
        "reminder_type": reminder_type,
        "timezone": user.timezone,
    }


def _create_or_get_job(
    db: Session,
    *,
    user: User,
    prefs: UserPreference,
    rule: ReminderRule,
    occ: TaskOccurrence,
    scheduled_for: datetime,
    idempotency_key: str,
    status_override: str | None = None,
) -> NotificationJob:
    """Idempotent notification job creation (BR-05)."""
    existing = db.scalar(
        select(NotificationJob).where(NotificationJob.idempotency_key == idempotency_key)
    )
    if existing is not None:
        return existing

    adjusted_time, deferred = adjust_for_quiet_hours(scheduled_for, prefs, user.timezone or "UTC")
    job_status = status_override or ("deferred_quiet_hours" if deferred else "pending")
    job = NotificationJob(
        user_id=user.id,
        reminder_rule_id=rule.id,
        occurrence_id=occ.id,
        idempotency_key=idempotency_key,
        scheduled_for=adjusted_time,
        status=job_status,
        payload=_build_notification_payload(user, prefs, occ, rule.reminder_type),
    )
    db.add(job)
    db.flush()
    return job


def create_reminder_for_occurrence(
    db: Session,
    *,
    user: User,
    occurrence: TaskOccurrence,
    offset_minutes: int,
    reminder_type: str = "pre_start",
    channel: str = "push",
    commit: bool = True,
) -> ReminderRule:
    prefs = get_or_create_preferences(db, user)
    rule = ReminderRule(
        user_id=user.id,
        occurrence_id=occurrence.id,
        reminder_type=reminder_type,
        offset_minutes=offset_minutes,
        channel=channel,
        is_active=True,
    )
    db.add(rule)
    db.flush()

    raw_time = _compute_reminder_time(occurrence, reminder_type, offset_minutes)
    idem_key = f"rem:{rule.id}:{occurrence.id}:{raw_time.strftime('%Y%m%dT%H%M')}"
    _create_or_get_job(
        db,
        user=user,
        prefs=prefs,
        rule=rule,
        occ=occurrence,
        scheduled_for=raw_time,
        idempotency_key=idem_key,
    )

    record_audit_event(
        db,
        user_id=user.id,
        event_type="reminder.created",
        entity_type="reminder_rule",
        entity_id=rule.id,
        metadata={"occurrence_id": occurrence.id, "reminder_type": reminder_type},
    )
    if commit:
        db.commit()
    return rule


def _serialize_reminder(rule: ReminderRule) -> ReminderOut:
    jobs = sorted(rule.jobs, key=lambda j: j.created_at, reverse=True)
    return ReminderOut(
        id=rule.id,
        user_id=rule.user_id,
        occurrence_id=rule.occurrence_id,
        reminder_type=rule.reminder_type,
        offset_minutes=rule.offset_minutes,
        channel=rule.channel,
        is_active=rule.is_active,
        created_at=rule.created_at,
        jobs=[NotificationJobOut.model_validate(j) for j in jobs],
    )


def create_reminder(db: Session, user: User, payload: ReminderCreate) -> ReminderOut:
    occ = db.scalar(
        select(TaskOccurrence)
        .options(selectinload(TaskOccurrence.task))
        .where(and_(TaskOccurrence.id == payload.occurrence_id, TaskOccurrence.user_id == user.id))
    )
    if not occ:
        raise AppError(
            code="OCCURRENCE_NOT_FOUND",
            message="Task occurrence not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    rule = create_reminder_for_occurrence(
        db,
        user=user,
        occurrence=occ,
        offset_minutes=payload.offset_minutes,
        reminder_type=payload.reminder_type,
        channel=payload.channel,
        commit=True,
    )
    loaded = db.scalar(
        select(ReminderRule)
        .options(selectinload(ReminderRule.jobs))
        .where(ReminderRule.id == rule.id)
    )
    return _serialize_reminder(loaded)


def list_reminders(db: Session, user: User) -> list[ReminderOut]:
    rules = db.scalars(
        select(ReminderRule)
        .options(selectinload(ReminderRule.jobs))
        .where(ReminderRule.user_id == user.id)
        .order_by(ReminderRule.created_at.desc())
    ).all()
    return [_serialize_reminder(r) for r in rules]


def _get_owned_reminder(db: Session, user: User, reminder_id: str) -> ReminderRule:
    rule = db.scalar(
        select(ReminderRule)
        .options(
            selectinload(ReminderRule.jobs),
            selectinload(ReminderRule.occurrence).selectinload(TaskOccurrence.task),
        )
        .where(and_(ReminderRule.id == reminder_id, ReminderRule.user_id == user.id))
    )
    if not rule:
        exists_other = db.scalar(select(ReminderRule.id).where(ReminderRule.id == reminder_id))
        if exists_other:
            raise AppError(
                code="FORBIDDEN",
                message="You do not have permission to access this reminder.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        raise AppError(
            code="REMINDER_NOT_FOUND",
            message="Reminder not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    return rule


def update_reminder(
    db: Session, user: User, reminder_id: str, payload: ReminderUpdate
) -> ReminderOut:
    rule = _get_owned_reminder(db, user, reminder_id)
    prefs = get_or_create_preferences(db, user)

    if payload.offset_minutes is not None:
        rule.offset_minutes = payload.offset_minutes
    if payload.reminder_type is not None:
        rule.reminder_type = payload.reminder_type
    if payload.channel is not None:
        rule.channel = payload.channel
    if payload.is_active is not None:
        rule.is_active = payload.is_active

    # Cancel pending jobs and recreate if active
    for job in rule.jobs:
        if job.status in ("pending", "deferred_quiet_hours", "snoozed"):
            job.status = "cancelled"

    if rule.is_active and rule.occurrence:
        raw_time = _compute_reminder_time(rule.occurrence, rule.reminder_type, rule.offset_minutes)
        idem_key = f"rem:{rule.id}:{rule.occurrence.id}:upd:{raw_time.strftime('%Y%m%dT%H%M')}:{len(rule.jobs)}"
        _create_or_get_job(
            db,
            user=user,
            prefs=prefs,
            rule=rule,
            occ=rule.occurrence,
            scheduled_for=raw_time,
            idempotency_key=idem_key,
        )

    db.commit()
    db.expire(rule, ["jobs"])
    refreshed = _get_owned_reminder(db, user, reminder_id)
    return _serialize_reminder(refreshed)


def delete_reminder(db: Session, user: User, reminder_id: str) -> dict[str, str]:
    rule = _get_owned_reminder(db, user, reminder_id)
    for job in rule.jobs:
        if job.status in ("pending", "deferred_quiet_hours", "snoozed"):
            job.status = "cancelled"
    db.delete(rule)
    db.commit()
    return {"status": "deleted", "reminder_id": reminder_id}


def snooze_reminder(
    db: Session, user: User, reminder_id: str, payload: SnoozeRequest
) -> ReminderOut:
    rule = _get_owned_reminder(db, user, reminder_id)
    prefs = get_or_create_preferences(db, user)

    for job in rule.jobs:
        if job.status in ("pending", "deferred_quiet_hours"):
            job.status = "snoozed"

    snooze_until = datetime.now(timezone.utc) + timedelta(minutes=payload.snooze_minutes)
    idem_key = f"snooze:{rule.id}:{snooze_until.strftime('%Y%m%dT%H%M%S')}:{len(rule.jobs)}"
    _create_or_get_job(
        db,
        user=user,
        prefs=prefs,
        rule=rule,
        occ=rule.occurrence,
        scheduled_for=snooze_until,
        idempotency_key=idem_key,
        status_override="pending",
    )
    record_audit_event(
        db,
        user_id=user.id,
        event_type="reminder.snoozed",
        entity_type="reminder_rule",
        entity_id=rule.id,
        metadata={"snooze_minutes": payload.snooze_minutes},
    )
    db.commit()
    db.expire(rule, ["jobs"])
    return _serialize_reminder(_get_owned_reminder(db, user, reminder_id))


def recalculate_reminders_for_occurrence(
    db: Session, user: User, occurrence: TaskOccurrence
) -> int:
    prefs = get_or_create_preferences(db, user)
    rules = db.scalars(
        select(ReminderRule)
        .options(selectinload(ReminderRule.jobs))
        .where(and_(ReminderRule.occurrence_id == occurrence.id, ReminderRule.is_active.is_(True)))
    ).all()
    count = 0
    for rule in rules:
        for job in rule.jobs:
            if job.status in ("pending", "deferred_quiet_hours", "snoozed"):
                job.status = "cancelled"
        raw_time = _compute_reminder_time(occurrence, rule.reminder_type, rule.offset_minutes)
        idem_key = f"rem:{rule.id}:{occurrence.id}:resched:{raw_time.strftime('%Y%m%dT%H%M')}:{len(rule.jobs)}"
        _create_or_get_job(
            db,
            user=user,
            prefs=prefs,
            rule=rule,
            occ=occurrence,
            scheduled_for=raw_time,
            idempotency_key=idem_key,
        )
        count += 1
    return count


def recalculate_reminders_for_timezone_change(
    db: Session, user: User, old_tz: str, new_tz: str
) -> int:
    """Recalculate all future pending/deferred reminder jobs when user changes timezone (TC-14)."""
    prefs = get_or_create_preferences(db, user)
    now = datetime.now(timezone.utc)
    jobs = db.scalars(
        select(NotificationJob)
        .options(
            selectinload(NotificationJob.reminder_rule)
            .selectinload(ReminderRule.occurrence)
            .selectinload(TaskOccurrence.task)
        )
        .where(
            and_(
                NotificationJob.user_id == user.id,
                NotificationJob.status.in_(["pending", "deferred_quiet_hours"]),
            )
        )
    ).all()

    recalculated = 0
    for job in jobs:
        rule = job.reminder_rule
        occ = rule.occurrence if rule else None
        if not rule or not occ or occ.scheduled_end < now:
            continue
        raw_time = _compute_reminder_time(occ, rule.reminder_type, rule.offset_minutes)
        adjusted_time, deferred = adjust_for_quiet_hours(raw_time, prefs, new_tz)
        job.scheduled_for = adjusted_time
        job.status = "deferred_quiet_hours" if deferred else "pending"
        payload = dict(job.payload or {})
        payload["timezone"] = new_tz
        payload["recalculated_from_tz"] = old_tz
        job.payload = payload
        recalculated += 1
    return recalculated


def dispatch_due_notification_jobs(
    db: Session, *, user_id: str | None = None, as_of: datetime | None = None
) -> dict[str, int]:
    """Process due notification jobs with retry logic and quiet-hours checks (TC-06)."""
    now = as_of or datetime.now(timezone.utc)
    stmt = select(NotificationJob).where(
        and_(
            NotificationJob.status.in_(["pending", "deferred_quiet_hours"]),
            NotificationJob.scheduled_for <= now,
        )
    )
    if user_id:
        stmt = stmt.where(NotificationJob.user_id == user_id)

    jobs = db.scalars(stmt).all()
    adapter = get_push_adapter()

    sent = 0
    failed = 0
    deferred = 0
    skipped = 0

    for job in jobs:
        user = db.get(User, job.user_id)
        occ = db.get(TaskOccurrence, job.occurrence_id)
        if not user or not occ or occ.occurrence_status in ("completed", "cancelled", "skipped"):
            job.status = "cancelled"
            skipped += 1
            continue

        prefs = get_or_create_preferences(db, user)
        if not prefs.notifications_enabled:
            job.status = "cancelled"
            skipped += 1
            continue

        # Re-check quiet hours at dispatch time
        adjusted, is_quiet = adjust_for_quiet_hours(now, prefs, user.timezone or "UTC")
        if is_quiet and adjusted > now:
            job.scheduled_for = adjusted
            job.status = "deferred_quiet_hours"
            deferred += 1
            continue

        job.attempts += 1
        result = adapter.send(
            to_token=prefs.expo_push_token,
            title=str(job.payload.get("title", "DayPilot AI Reminder")),
            body=str(job.payload.get("body", "Scheduled task reminder")),
            data=dict(job.payload or {}),
        )
        if result.success:
            job.status = "sent"
            job.provider_message_id = result.provider_message_id
            job.sent_at = now
            job.last_error = None
            sent += 1
        else:
            job.last_error = result.error
            if job.attempts >= job.max_attempts:
                job.status = "failed"
            else:
                # Exponential backoff retry in 2 * attempts minutes
                job.scheduled_for = now + timedelta(minutes=2 * job.attempts)
                job.status = "pending"
            failed += 1

    db.commit()
    return {"sent": sent, "failed": failed, "deferred": deferred, "skipped": skipped}
