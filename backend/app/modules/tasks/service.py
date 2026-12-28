from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import status
from sqlalchemy import and_, select
from sqlalchemy.orm import Session, selectinload

from app.core.audit import record_audit_event
from app.core.exceptions import AppError
from app.database.models import (
    NotificationJob,
    RecurrenceRule,
    ReminderRule,
    ScheduleItem,
    Task,
    TaskOccurrence,
    User,
)
from app.modules.tasks.schemas import OccurrenceOut, RecurrenceRuleIn, TaskCreate, TaskOut, TaskUpdate


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def generate_recurrence_starts(
    rule: RecurrenceRuleIn,
    base_start: datetime,
    tz_name: str,
) -> list[datetime]:
    """Generate unique UTC start datetimes respecting DST/local wall-clock time."""
    tz = ZoneInfo(tz_name)
    start_local = _ensure_utc(rule.start_date or base_start).astimezone(tz)
    end_local = _ensure_utc(rule.end_date).astimezone(tz) if rule.end_date else None
    max_count = rule.max_occurrences or 14

    results: list[datetime] = []
    seen_keys: set[str] = set()

    if rule.frequency == "daily":
        cursor = start_local
        while len(results) < max_count:
            if end_local and cursor > end_local:
                break
            utc_dt = cursor.astimezone(timezone.utc)
            key = utc_dt.strftime("%Y%m%dT%H%M")
            if key not in seen_keys:
                seen_keys.add(key)
                results.append(utc_dt)
            next_date = (cursor + timedelta(days=rule.interval)).date()
            cursor = datetime.combine(next_date, start_local.timetz()).replace(tzinfo=tz)
    else:
        # weekly or custom days_of_week
        target_days = sorted(set(rule.days_of_week or [start_local.weekday()]))
        week_start = start_local.date() - timedelta(days=start_local.weekday())
        week_index = 0
        safety = 0
        while len(results) < max_count and safety < 400:
            safety += 1
            for day_idx in target_days:
                candidate_date = week_start + timedelta(days=week_index * 7 * rule.interval + day_idx)
                candidate_local = datetime.combine(candidate_date, start_local.timetz()).replace(tzinfo=tz)
                if candidate_local < start_local:
                    continue
                if end_local and candidate_local > end_local:
                    return results
                utc_dt = candidate_local.astimezone(timezone.utc)
                key = utc_dt.strftime("%Y%m%dT%H%M")
                if key not in seen_keys:
                    seen_keys.add(key)
                    results.append(utc_dt)
                    if len(results) >= max_count:
                        break
            week_index += 1

    return results


def _serialize_task(task: Task) -> TaskOut:
    occurrences = [
        OccurrenceOut(
            id=o.id,
            task_id=o.task_id,
            occurrence_key=o.occurrence_key,
            scheduled_start=o.scheduled_start,
            scheduled_end=o.scheduled_end,
            occurrence_status=o.occurrence_status,
            is_fixed=o.is_fixed,
            task_title=task.title,
            task_priority=task.priority,
            task_category=task.category,
        )
        for o in sorted(task.occurrences, key=lambda x: x.scheduled_start)
    ]
    return TaskOut(
        id=task.id,
        user_id=task.user_id,
        title=task.title,
        description=task.description,
        category=task.category,
        priority=task.priority,
        status=task.status,
        estimated_minutes=task.estimated_minutes,
        scheduled_start=task.scheduled_start,
        scheduled_end=task.scheduled_end,
        due_at=task.due_at,
        is_fixed=task.is_fixed,
        notes=task.notes,
        is_archived=task.is_archived,
        created_at=task.created_at,
        updated_at=task.updated_at,
        recurrence_rule=task.recurrence_rule,
        occurrences=occurrences,
    )


def create_task(db: Session, user: User, payload: TaskCreate) -> TaskOut:
    scheduled_start = _ensure_utc(payload.scheduled_start) if payload.scheduled_start else None
    scheduled_end = _ensure_utc(payload.scheduled_end) if payload.scheduled_end else None
    due_at = _ensure_utc(payload.due_at) if payload.due_at else None

    if scheduled_start and not scheduled_end:
        scheduled_end = scheduled_start + timedelta(minutes=payload.estimated_minutes)
    if scheduled_start and scheduled_end and scheduled_end <= scheduled_start:
        raise AppError(
            code="INVALID_TIME_RANGE",
            message="scheduled_end must be strictly after scheduled_start.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    duration = (
        int((scheduled_end - scheduled_start).total_seconds() // 60)
        if scheduled_start and scheduled_end
        else payload.estimated_minutes
    )

    task = Task(
        user_id=user.id,
        title=payload.title.strip(),
        description=payload.description,
        category=payload.category.strip(),
        priority=payload.priority,
        status="planned",
        estimated_minutes=max(5, duration),
        scheduled_start=scheduled_start,
        scheduled_end=scheduled_end,
        due_at=due_at,
        is_fixed=payload.is_fixed,
        notes=payload.notes,
    )
    db.add(task)
    db.flush()

    created_occurrences: list[TaskOccurrence] = []

    if payload.recurrence is not None:
        base_start = scheduled_start or _ensure_utc(
            payload.recurrence.start_date or datetime.now(timezone.utc)
        )
        rec = RecurrenceRule(
            task_id=task.id,
            frequency=payload.recurrence.frequency,
            interval=payload.recurrence.interval,
            days_of_week=payload.recurrence.days_of_week,
            start_date=base_start,
            end_date=_ensure_utc(payload.recurrence.end_date)
            if payload.recurrence.end_date
            else None,
            max_occurrences=payload.recurrence.max_occurrences,
            timezone=user.timezone,
        )
        db.add(rec)
        db.flush()

        starts = generate_recurrence_starts(payload.recurrence, base_start, user.timezone)
        for idx, occ_start in enumerate(starts):
            occ_end = occ_start + timedelta(minutes=task.estimated_minutes)
            occ = TaskOccurrence(
                task_id=task.id,
                user_id=user.id,
                occurrence_key=f"rec-{occ_start.strftime('%Y%m%dT%H%M')}-{idx}",
                scheduled_start=occ_start,
                scheduled_end=occ_end,
                occurrence_status="planned",
                is_fixed=task.is_fixed,
            )
            db.add(occ)
            db.flush()
            created_occurrences.append(occ)
            db.add(
                ScheduleItem(
                    user_id=user.id,
                    occurrence_id=occ.id,
                    start_time=occ_start,
                    end_time=occ_end,
                    status="active",
                    is_locked=task.is_fixed,
                    source="recurrence",
                )
            )
    elif scheduled_start and scheduled_end:
        occ = TaskOccurrence(
            task_id=task.id,
            user_id=user.id,
            occurrence_key=f"single-{scheduled_start.strftime('%Y%m%dT%H%M')}",
            scheduled_start=scheduled_start,
            scheduled_end=scheduled_end,
            occurrence_status="planned",
            is_fixed=task.is_fixed,
        )
        db.add(occ)
        db.flush()
        created_occurrences.append(occ)
        db.add(
            ScheduleItem(
                user_id=user.id,
                occurrence_id=occ.id,
                start_time=scheduled_start,
                end_time=scheduled_end,
                status="active",
                is_locked=task.is_fixed,
                source="manual",
            )
        )

    if payload.create_default_reminder and created_occurrences:
        try:
            from app.modules.reminders.service import create_reminder_for_occurrence
            from app.modules.users.service import get_or_create_preferences

            prefs = get_or_create_preferences(db, user)
            offset = (
                payload.reminder_offset_minutes
                if payload.reminder_offset_minutes is not None
                else prefs.default_reminder_offset_minutes
            )
            channel = payload.reminder_channel or prefs.default_reminder_channel or "both"
            for occ in created_occurrences[:7]:
                create_reminder_for_occurrence(
                    db,
                    user=user,
                    occurrence=occ,
                    offset_minutes=offset,
                    reminder_type="pre_start",
                    channel=channel,
                    commit=False,
                )
        except ImportError:
            pass

    record_audit_event(
        db,
        user_id=user.id,
        event_type="task.created",
        entity_type="task",
        entity_id=task.id,
        metadata={
            "priority": task.priority,
            "recurring": payload.recurrence is not None,
            "occurrences_created": len(created_occurrences),
        },
    )
    db.commit()
    return get_task_by_id(db, user, task.id)


def list_tasks(
    db: Session,
    user: User,
    *,
    status_filter: str | None = None,
    priority_filter: str | None = None,
    category_filter: str | None = None,
    search: str | None = None,
    include_archived: bool = False,
) -> list[TaskOut]:
    stmt = (
        select(Task)
        .options(selectinload(Task.recurrence_rule), selectinload(Task.occurrences))
        .where(Task.user_id == user.id)
    )
    if not include_archived:
        stmt = stmt.where(Task.is_archived.is_(False))
    if status_filter:
        stmt = stmt.where(Task.status == status_filter)
    if priority_filter:
        stmt = stmt.where(Task.priority == priority_filter)
    if category_filter:
        stmt = stmt.where(Task.category == category_filter)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(Task.title.ilike(pattern))

    stmt = stmt.order_by(Task.created_at.desc())
    tasks = db.scalars(stmt).all()
    return [_serialize_task(t) for t in tasks]


def _get_owned_task(db: Session, user: User, task_id: str) -> Task:
    task = db.scalar(
        select(Task)
        .options(selectinload(Task.recurrence_rule), selectinload(Task.occurrences))
        .where(and_(Task.id == task_id, Task.user_id == user.id))
    )
    if not task:
        # Distinguish not-found vs forbidden safely by returning 404/403
        exists_other = db.scalar(select(Task.id).where(Task.id == task_id))
        if exists_other:
            raise AppError(
                code="FORBIDDEN",
                message="You do not have permission to access this task.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        raise AppError(
            code="TASK_NOT_FOUND",
            message="Task not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    return task


def get_task_by_id(db: Session, user: User, task_id: str) -> TaskOut:
    task = _get_owned_task(db, user, task_id)
    return _serialize_task(task)


def update_task(db: Session, user: User, task_id: str, payload: TaskUpdate) -> TaskOut:
    task = _get_owned_task(db, user, task_id)
    now = datetime.now(timezone.utc)

    # Single-occurrence edit on a recurring task
    if payload.update_scope == "single" and payload.occurrence_id:
        occ = db.scalar(
            select(TaskOccurrence).where(
                and_(
                    TaskOccurrence.id == payload.occurrence_id,
                    TaskOccurrence.task_id == task.id,
                    TaskOccurrence.user_id == user.id,
                )
            )
        )
        if not occ:
            raise AppError(
                code="OCCURRENCE_NOT_FOUND",
                message="Specified task occurrence not found.",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        if payload.scheduled_start:
            new_start = _ensure_utc(payload.scheduled_start)
            new_end = (
                _ensure_utc(payload.scheduled_end)
                if payload.scheduled_end
                else new_start + timedelta(minutes=payload.estimated_minutes or task.estimated_minutes)
            )
            if new_end <= new_start:
                raise AppError(
                    code="INVALID_TIME_RANGE",
                    message="scheduled_end must be strictly after scheduled_start.",
                    status_code=status.HTTP_400_BAD_REQUEST,
                )
            occ.scheduled_start = new_start
            occ.scheduled_end = new_end
            for item in db.scalars(
                select(ScheduleItem).where(
                    and_(ScheduleItem.occurrence_id == occ.id, ScheduleItem.status == "active")
                )
            ).all():
                item.start_time = new_start
                item.end_time = new_end
        if payload.status:
            occ.occurrence_status = payload.status
        if payload.is_fixed is not None:
            occ.is_fixed = payload.is_fixed
        record_audit_event(
            db,
            user_id=user.id,
            event_type="task.occurrence_updated",
            entity_type="task_occurrence",
            entity_id=occ.id,
            metadata={"scope": "single"},
        )
        db.commit()
        return get_task_by_id(db, user, task.id)

    # Whole-task / all-future update
    if payload.title is not None:
        task.title = payload.title.strip()
    if payload.description is not None:
        task.description = payload.description
    if payload.category is not None:
        task.category = payload.category.strip()
    if payload.priority is not None:
        task.priority = payload.priority
    if payload.status is not None:
        task.status = payload.status
    if payload.estimated_minutes is not None:
        task.estimated_minutes = payload.estimated_minutes
    if payload.due_at is not None:
        task.due_at = _ensure_utc(payload.due_at)
    if payload.is_fixed is not None:
        task.is_fixed = payload.is_fixed
    if payload.notes is not None:
        task.notes = payload.notes
    if payload.is_archived is not None:
        task.is_archived = payload.is_archived

    if payload.scheduled_start is not None:
        new_start = _ensure_utc(payload.scheduled_start)
        new_end = (
            _ensure_utc(payload.scheduled_end)
            if payload.scheduled_end
            else new_start + timedelta(minutes=task.estimated_minutes)
        )
        if new_end <= new_start:
            raise AppError(
                code="INVALID_TIME_RANGE",
                message="scheduled_end must be strictly after scheduled_start.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        task.scheduled_start = new_start
        task.scheduled_end = new_end

        if not task.occurrences:
            occ = TaskOccurrence(
                task_id=task.id,
                user_id=user.id,
                occurrence_key=f"single-{new_start.strftime('%Y%m%dT%H%M')}",
                scheduled_start=new_start,
                scheduled_end=new_end,
                occurrence_status=task.status,
                is_fixed=task.is_fixed,
            )
            db.add(occ)
            db.flush()
            db.add(
                ScheduleItem(
                    user_id=user.id,
                    occurrence_id=occ.id,
                    start_time=new_start,
                    end_time=new_end,
                    status="active",
                    is_locked=task.is_fixed,
                    source="manual",
                )
            )
        elif not task.recurrence_rule:
            occ = task.occurrences[0]
            occ.scheduled_start = new_start
            occ.scheduled_end = new_end
            occ.is_fixed = task.is_fixed
            for item in db.scalars(
                select(ScheduleItem).where(
                    and_(ScheduleItem.occurrence_id == occ.id, ScheduleItem.status == "active")
                )
            ).all():
                item.start_time = new_start
                item.end_time = new_end
                item.is_locked = task.is_fixed
        else:
            # Update duration/time-of-day on future occurrences
            duration = new_end - new_start
            for occ in task.occurrences:
                if occ.scheduled_start >= now and occ.occurrence_status == "planned":
                    occ.scheduled_end = occ.scheduled_start + duration
                    for item in db.scalars(
                        select(ScheduleItem).where(
                            and_(ScheduleItem.occurrence_id == occ.id, ScheduleItem.status == "active")
                        )
                    ).all():
                        item.end_time = occ.scheduled_end

    record_audit_event(
        db,
        user_id=user.id,
        event_type="task.updated",
        entity_type="task",
        entity_id=task.id,
        metadata={"scope": payload.update_scope},
    )
    db.commit()
    return get_task_by_id(db, user, task.id)


def delete_or_archive_task(
    db: Session, user: User, task_id: str, *, hard_delete: bool = False
) -> dict[str, object]:
    """Archive or delete a task and cancel all related future occurrences, schedule items, and notification jobs (TC-15)."""
    task = _get_owned_task(db, user, task_id)
    now = datetime.now(timezone.utc)
    occ_ids = [o.id for o in task.occurrences]

    cancelled_jobs = 0
    if occ_ids:
        jobs = db.scalars(
            select(NotificationJob).where(
                and_(
                    NotificationJob.occurrence_id.in_(occ_ids),
                    NotificationJob.status.in_(["pending", "snoozed", "deferred_quiet_hours"]),
                )
            )
        ).all()
        for job in jobs:
            job.status = "cancelled"
            cancelled_jobs += 1

        rules = db.scalars(
            select(ReminderRule).where(ReminderRule.occurrence_id.in_(occ_ids))
        ).all()
        for rule in rules:
            rule.is_active = False

        items = db.scalars(
            select(ScheduleItem).where(
                and_(ScheduleItem.occurrence_id.in_(occ_ids), ScheduleItem.status == "active")
            )
        ).all()
        for item in items:
            item.status = "cancelled"

        for occ in task.occurrences:
            if occ.scheduled_start >= now or occ.occurrence_status in ("planned", "in_progress"):
                occ.occurrence_status = "cancelled"

    if hard_delete:
        record_audit_event(
            db,
            user_id=user.id,
            event_type="task.deleted",
            entity_type="task",
            entity_id=task.id,
            metadata={"cancelled_jobs": cancelled_jobs},
        )
        db.delete(task)
    else:
        task.is_archived = True
        task.status = "cancelled"
        record_audit_event(
            db,
            user_id=user.id,
            event_type="task.archived",
            entity_type="task",
            entity_id=task.id,
            metadata={"cancelled_jobs": cancelled_jobs},
        )
    db.commit()
    return {
        "status": "deleted" if hard_delete else "archived",
        "task_id": task_id,
        "cancelled_notification_jobs": cancelled_jobs,
    }


def get_today_tasks(db: Session, user: User) -> list[TaskOut]:
    tz = ZoneInfo(user.timezone or "UTC")
    now_local = datetime.now(tz)
    day_start = datetime(now_local.year, now_local.month, now_local.day, 0, 0, 0, tzinfo=tz).astimezone(
        timezone.utc
    )
    day_end = day_start + timedelta(days=1)

    tasks = db.scalars(
        select(Task)
        .options(selectinload(Task.recurrence_rule), selectinload(Task.occurrences))
        .where(and_(Task.user_id == user.id, Task.is_archived.is_(False)))
    ).all()

    matched: list[TaskOut] = []
    for t in tasks:
        has_today_occ = any(
            day_start <= o.scheduled_start < day_end and o.occurrence_status != "cancelled"
            for o in t.occurrences
        )
        due_today = t.due_at is not None and day_start <= t.due_at < day_end
        unscheduled_pending = not t.occurrences and t.status in ("planned", "in_progress")
        if has_today_occ or due_today or unscheduled_pending:
            matched.append(_serialize_task(t))
    return matched


def get_upcoming_tasks(db: Session, user: User, days: int = 7) -> list[TaskOut]:
    now = datetime.now(timezone.utc)
    horizon = now + timedelta(days=days)
    tasks = db.scalars(
        select(Task)
        .options(selectinload(Task.recurrence_rule), selectinload(Task.occurrences))
        .where(and_(Task.user_id == user.id, Task.is_archived.is_(False)))
    ).all()

    matched: list[TaskOut] = []
    for t in tasks:
        has_future_occ = any(
            now <= o.scheduled_start <= horizon and o.occurrence_status != "cancelled"
            for o in t.occurrences
        )
        due_upcoming = t.due_at is not None and now <= t.due_at <= horizon
        if has_future_occ or due_upcoming:
            matched.append(_serialize_task(t))
    return matched
