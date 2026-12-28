from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from fastapi import status
from sqlalchemy import and_, select
from sqlalchemy.orm import Session, selectinload

from app.core.audit import record_audit_event
from app.core.exceptions import AppError
from app.database.models import (
    AvailabilityBlock,
    ScheduleItem,
    ScheduleProposal,
    Task,
    TaskOccurrence,
    User,
)
from app.modules.scheduling.engine import (
    SchedulableTask,
    TimeInterval,
    compute_free_slots,
    day_work_window_utc,
    detect_overlaps,
    generate_daily_plan,
    validate_proposed_changes_against_fixed,
)
from app.modules.scheduling.schemas import (
    AvailabilityBlockCreate,
    AvailabilityBlockOut,
    ConflictOut,
    DayScheduleOut,
    PlanScheduleRequest,
    RescheduleOptionsOut,
    RescheduleOptionsRequest,
    ScheduleProposalOut,
    ScheduleTimelineItemOut,
    TimeSlotOut,
    WeekScheduleOut,
)
from app.modules.users.service import get_or_create_preferences


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def create_availability_block(
    db: Session, user: User, payload: AvailabilityBlockCreate
) -> AvailabilityBlockOut:
    block = AvailabilityBlock(
        user_id=user.id,
        title=payload.title.strip(),
        block_type=payload.block_type,
        start_time=_ensure_utc(payload.start_time),
        end_time=_ensure_utc(payload.end_time),
        source=payload.source,
    )
    db.add(block)
    record_audit_event(
        db,
        user_id=user.id,
        event_type="availability.created",
        entity_type="availability_block",
        entity_id=block.id,
        metadata={"block_type": block.block_type},
    )
    db.commit()
    db.refresh(block)
    return AvailabilityBlockOut.model_validate(block)


def list_availability_blocks(
    db: Session, user: User, start: datetime | None = None, end: datetime | None = None
) -> list[AvailabilityBlockOut]:
    stmt = select(AvailabilityBlock).where(AvailabilityBlock.user_id == user.id)
    if start:
        stmt = stmt.where(AvailabilityBlock.end_time > _ensure_utc(start))
    if end:
        stmt = stmt.where(AvailabilityBlock.start_time < _ensure_utc(end))
    stmt = stmt.order_by(AvailabilityBlock.start_time.asc())
    blocks = db.scalars(stmt).all()
    return [AvailabilityBlockOut.model_validate(b) for b in blocks]


def delete_availability_block(db: Session, user: User, block_id: str) -> dict[str, str]:
    block = db.scalar(
        select(AvailabilityBlock).where(
            and_(AvailabilityBlock.id == block_id, AvailabilityBlock.user_id == user.id)
        )
    )
    if not block:
        raise AppError(
            code="AVAILABILITY_NOT_FOUND",
            message="Availability block not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    db.delete(block)
    db.commit()
    return {"status": "deleted", "block_id": block_id}


def _collect_day_data(db: Session, user: User, target_day: date):
    prefs = get_or_create_preferences(db, user)
    tz_name = user.timezone or "UTC"
    tz = ZoneInfo(tz_name)
    day_start = datetime(target_day.year, target_day.month, target_day.day, 0, 0, 0, tzinfo=tz).astimezone(
        timezone.utc
    )
    day_end = day_start + timedelta(days=1)

    items = db.scalars(
        select(ScheduleItem)
        .options(selectinload(ScheduleItem.occurrence).selectinload(TaskOccurrence.task))
        .where(
            and_(
                ScheduleItem.user_id == user.id,
                ScheduleItem.status == "active",
                ScheduleItem.end_time > day_start,
                ScheduleItem.start_time < day_end,
            )
        )
        .order_by(ScheduleItem.start_time.asc())
    ).all()

    blocks = db.scalars(
        select(AvailabilityBlock)
        .where(
            and_(
                AvailabilityBlock.user_id == user.id,
                AvailabilityBlock.end_time > day_start,
                AvailabilityBlock.start_time < day_end,
            )
        )
        .order_by(AvailabilityBlock.start_time.asc())
    ).all()

    return prefs, day_start, day_end, items, blocks


def get_day_schedule(db: Session, user: User, target_day: date | None = None) -> DayScheduleOut:
    tz = ZoneInfo(user.timezone or "UTC")
    day = target_day or datetime.now(tz).date()
    prefs, _, _, items, blocks = _collect_day_data(db, user, day)

    work_start, work_end = day_work_window_utc(
        day, prefs.workday_start, prefs.workday_end, user.timezone or "UTC"
    )

    timeline: list[ScheduleTimelineItemOut] = []
    busy_intervals: list[TimeInterval] = []

    for item in items:
        occ = item.occurrence
        task = occ.task if occ else None
        if not occ or not task:
            continue
        timeline.append(
            ScheduleTimelineItemOut(
                schedule_item_id=item.id,
                occurrence_id=occ.id,
                task_id=task.id,
                task_title=task.title,
                category=task.category,
                priority=task.priority,
                occurrence_status=occ.occurrence_status,
                start_time=item.start_time,
                end_time=item.end_time,
                is_locked=item.is_locked or occ.is_fixed,
                source=item.source,
            )
        )
        if occ.occurrence_status not in ("cancelled", "skipped"):
            busy_intervals.append(
                TimeInterval(
                    start=item.start_time,
                    end=item.end_time,
                    label=task.title,
                    item_id=occ.id,
                    is_fixed=item.is_locked or occ.is_fixed,
                )
            )

    for b in blocks:
        if b.block_type in ("unavailable", "fixed_commitment"):
            busy_intervals.append(
                TimeInterval(
                    start=b.start_time,
                    end=b.end_time,
                    label=b.title,
                    item_id=b.id,
                    is_fixed=True,
                )
            )

    conflicts = [
        ConflictOut(
            conflict_type=c.conflict_type,
            message=c.message,
            involved_ids=c.involved_ids,
        )
        for c in detect_overlaps(busy_intervals)
    ]

    free = compute_free_slots(
        window_start=work_start,
        window_end=work_end,
        busy_intervals=busy_intervals,
        min_duration_minutes=15,
    )
    free_slots = [
        TimeSlotOut(
            start_time=slot.start,
            end_time=slot.end,
            duration_minutes=int((slot.end - slot.start).total_seconds() // 60),
            label=slot.label,
        )
        for slot in free
    ]

    return DayScheduleOut(
        date=day.isoformat(),
        timezone=user.timezone or "UTC",
        workday_start=prefs.workday_start,
        workday_end=prefs.workday_end,
        items=timeline,
        availability_blocks=[AvailabilityBlockOut.model_validate(b) for b in blocks],
        free_slots=free_slots,
        conflicts=conflicts,
    )


def get_week_schedule(db: Session, user: User, start_day: date | None = None) -> WeekScheduleOut:
    tz = ZoneInfo(user.timezone or "UTC")
    start = start_day or datetime.now(tz).date()
    days = [get_day_schedule(db, user, start + timedelta(days=offset)) for offset in range(7)]
    return WeekScheduleOut(
        start_date=start.isoformat(),
        end_date=(start + timedelta(days=6)).isoformat(),
        timezone=user.timezone or "UTC",
        days=days,
    )


def generate_schedule_proposal(
    db: Session,
    user: User,
    payload: PlanScheduleRequest,
    *,
    actor: str = "user",
) -> ScheduleProposalOut:
    tz = ZoneInfo(user.timezone or "UTC")
    target_day = payload.target_date or datetime.now(tz).date()
    prefs, _, _, existing_items, blocks = _collect_day_data(db, user, target_day)

    work_start, work_end = day_work_window_utc(
        target_day, prefs.workday_start, prefs.workday_end, user.timezone or "UTC"
    )

    busy_intervals: list[TimeInterval] = []
    scheduled_task_ids: set[str] = set()
    for item in existing_items:
        occ = item.occurrence
        task = occ.task if occ else None
        if not occ or not task:
            continue
        if occ.occurrence_status not in ("cancelled", "skipped"):
            scheduled_task_ids.add(task.id)
            busy_intervals.append(
                TimeInterval(
                    start=item.start_time,
                    end=item.end_time,
                    label=task.title,
                    item_id=occ.id,
                    is_fixed=item.is_locked or occ.is_fixed,
                )
            )
    for b in blocks:
        if b.block_type in ("unavailable", "fixed_commitment"):
            busy_intervals.append(
                TimeInterval(
                    start=b.start_time,
                    end=b.end_time,
                    label=b.title,
                    item_id=b.id,
                    is_fixed=True,
                )
            )

    stmt = (
        select(Task)
        .options(selectinload(Task.occurrences))
        .where(
            and_(
                Task.user_id == user.id,
                Task.is_archived.is_(False),
                Task.status.in_(["planned", "in_progress", "missed", "partially_completed"]),
            )
        )
    )
    if payload.task_ids:
        stmt = stmt.where(Task.id.in_(payload.task_ids))
    tasks = db.scalars(stmt).all()

    candidates: list[SchedulableTask] = []
    for t in tasks:
        if payload.include_unscheduled_only and t.id in scheduled_task_ids:
            continue
        candidates.append(
            SchedulableTask(
                task_id=t.id,
                title=t.title,
                priority=t.priority,
                estimated_minutes=t.estimated_minutes,
                due_at=t.due_at,
                created_at=t.created_at,
            )
        )

    break_mins = prefs.break_buffer_minutes if payload.respect_breaks else 0
    placements, conflicts = generate_daily_plan(
        window_start=work_start,
        window_end=work_end,
        busy_intervals=busy_intervals,
        candidate_tasks=candidates,
        break_buffer_minutes=break_mins,
    )

    proposed_changes = [
        {
            "action": "schedule_task",
            "task_id": p.task_id,
            "task_title": p.task_title,
            "occurrence_id": p.occurrence_id,
            "previous_start": p.previous_start.isoformat() if p.previous_start else None,
            "previous_end": p.previous_end.isoformat() if p.previous_end else None,
            "proposed_start": p.proposed_start.isoformat(),
            "proposed_end": p.proposed_end.isoformat(),
            "priority": p.priority,
            "reason": p.reason,
        }
        for p in placements
    ]
    serialized_conflicts = [
        {
            "conflict_type": c.conflict_type,
            "message": c.message,
            "involved_ids": c.involved_ids,
        }
        for c in conflicts
    ]

    if placements:
        rationale = (
            f"Generated {len(placements)} schedule placement(s) for {target_day.isoformat()} "
            f"based on task priority, deadlines, working hours ({prefs.workday_start}-{prefs.workday_end}), "
            f"and {break_mins}m breaks. Review and approve to apply."
        )
    elif conflicts:
        rationale = (
            f"Unable to place remaining tasks cleanly on {target_day.isoformat()} due to "
            f"{len(conflicts)} conflict(s). See conflicts for details."
        )
    else:
        rationale = f"No unscheduled pending tasks required placement on {target_day.isoformat()}."

    proposal = ScheduleProposal(
        user_id=user.id,
        proposal_type="daily_plan",
        target_date=target_day.isoformat(),
        rationale=rationale,
        proposed_changes=proposed_changes,
        conflicts=serialized_conflicts,
        status="pending",
    )
    db.add(proposal)
    record_audit_event(
        db,
        user_id=user.id,
        event_type="schedule.proposal_created",
        entity_type="schedule_proposal",
        entity_id=proposal.id,
        actor=actor,
        metadata={
            "target_date": target_day.isoformat(),
            "placements": len(proposed_changes),
            "conflicts": len(serialized_conflicts),
        },
    )
    db.commit()
    db.refresh(proposal)
    return ScheduleProposalOut.model_validate(proposal)


def list_proposals(
    db: Session, user: User, status_filter: str | None = None
) -> list[ScheduleProposalOut]:
    stmt = select(ScheduleProposal).where(ScheduleProposal.user_id == user.id)
    if status_filter:
        stmt = stmt.where(ScheduleProposal.status == status_filter)
    stmt = stmt.order_by(ScheduleProposal.created_at.desc())
    rows = db.scalars(stmt).all()
    return [ScheduleProposalOut.model_validate(r) for r in rows]


def _get_owned_proposal(db: Session, user: User, proposal_id: str) -> ScheduleProposal:
    proposal = db.scalar(
        select(ScheduleProposal).where(
            and_(ScheduleProposal.id == proposal_id, ScheduleProposal.user_id == user.id)
        )
    )
    if not proposal:
        exists_other = db.scalar(
            select(ScheduleProposal.id).where(ScheduleProposal.id == proposal_id)
        )
        if exists_other:
            raise AppError(
                code="FORBIDDEN",
                message="You do not have permission to access this proposal.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        raise AppError(
            code="PROPOSAL_NOT_FOUND",
            message="Schedule proposal not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    return proposal


def approve_proposal(
    db: Session, user: User, proposal_id: str, *, actor: str = "user"
) -> ScheduleProposalOut:
    """Validate and transactionally apply an approved schedule proposal (BR-07, BR-08, BR-09)."""
    proposal = _get_owned_proposal(db, user, proposal_id)
    if proposal.status != "pending":
        raise AppError(
            code="PROPOSAL_ALREADY_PROCESSED",
            message=f"Proposal is already '{proposal.status}' and cannot be approved again.",
            status_code=status.HTTP_409_CONFLICT,
        )

    # Collect fixed commitments across affected time windows for backend validation (BR-03, BR-08)
    fixed_intervals: list[TimeInterval] = []
    fixed_blocks = db.scalars(
        select(AvailabilityBlock).where(
            and_(
                AvailabilityBlock.user_id == user.id,
                AvailabilityBlock.block_type.in_(["unavailable", "fixed_commitment"]),
            )
        )
    ).all()
    for b in fixed_blocks:
        fixed_intervals.append(
            TimeInterval(start=b.start_time, end=b.end_time, label=b.title, item_id=b.id, is_fixed=True)
        )

    fixed_items = db.scalars(
        select(ScheduleItem)
        .options(selectinload(ScheduleItem.occurrence).selectinload(TaskOccurrence.task))
        .where(
            and_(
                ScheduleItem.user_id == user.id,
                ScheduleItem.status == "active",
                ScheduleItem.is_locked.is_(True),
            )
        )
    ).all()
    for fi in fixed_items:
        occ = fi.occurrence
        title = occ.task.title if occ and occ.task else "Fixed task"
        fixed_intervals.append(
            TimeInterval(
                start=fi.start_time,
                end=fi.end_time,
                label=title,
                item_id=fi.occurrence_id,
                is_fixed=True,
            )
        )

    validation_conflicts = validate_proposed_changes_against_fixed(
        proposal.proposed_changes, fixed_intervals
    )
    if validation_conflicts:
        raise AppError(
            code="PROPOSAL_VALIDATION_FAILED",
            message="Proposed schedule conflicts with fixed commitments or has invalid time windows.",
            status_code=status.HTTP_409_CONFLICT,
            details=[c.message for c in validation_conflicts],
        )

    affected_occurrences: list[TaskOccurrence] = []

    for change in proposal.proposed_changes:
        task = db.scalar(
            select(Task).where(and_(Task.id == change["task_id"], Task.user_id == user.id))
        )
        if not task:
            raise AppError(
                code="TASK_NOT_FOUND",
                message=f"Task {change['task_id']} no longer exists.",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        p_start = _ensure_utc(datetime.fromisoformat(str(change["proposed_start"])))
        p_end = _ensure_utc(datetime.fromisoformat(str(change["proposed_end"])))

        occ_id = change.get("occurrence_id")
        if change.get("action") == "reschedule_occurrence" and occ_id:
            occ = db.scalar(
                select(TaskOccurrence).where(
                    and_(TaskOccurrence.id == occ_id, TaskOccurrence.user_id == user.id)
                )
            )
            if not occ:
                raise AppError(
                    code="OCCURRENCE_NOT_FOUND",
                    message="Target occurrence not found.",
                    status_code=status.HTTP_404_NOT_FOUND,
                )
            occ.scheduled_start = p_start
            occ.scheduled_end = p_end
            occ.occurrence_status = "planned"
            task.status = "planned"

            active_items = db.scalars(
                select(ScheduleItem).where(
                    and_(ScheduleItem.occurrence_id == occ.id, ScheduleItem.status == "active")
                )
            ).all()
            if active_items:
                for item in active_items:
                    item.start_time = p_start
                    item.end_time = p_end
                    item.source = "proposal_approved"
            else:
                db.add(
                    ScheduleItem(
                        user_id=user.id,
                        occurrence_id=occ.id,
                        start_time=p_start,
                        end_time=p_end,
                        status="active",
                        is_locked=occ.is_fixed,
                        source="proposal_approved",
                    )
                )
            affected_occurrences.append(occ)
        else:
            occ_key = f"plan-{p_start.strftime('%Y%m%dT%H%M')}-{proposal.id[:8]}"
            occ = TaskOccurrence(
                task_id=task.id,
                user_id=user.id,
                occurrence_key=occ_key,
                scheduled_start=p_start,
                scheduled_end=p_end,
                occurrence_status="planned",
                is_fixed=task.is_fixed,
            )
            db.add(occ)
            db.flush()
            db.add(
                ScheduleItem(
                    user_id=user.id,
                    occurrence_id=occ.id,
                    start_time=p_start,
                    end_time=p_end,
                    status="active",
                    is_locked=task.is_fixed,
                    source="proposal_approved",
                )
            )
            task.scheduled_start = p_start
            task.scheduled_end = p_end
            affected_occurrences.append(occ)

    # Recalculate or auto-create default reminders for moved/scheduled occurrences
    try:
        from app.modules.reminders.service import (
            create_reminder_for_occurrence,
            recalculate_reminders_for_occurrence,
        )

        prefs = get_or_create_preferences(db, user)
        for occ in affected_occurrences:
            updated_count = recalculate_reminders_for_occurrence(db, user, occ)
            if updated_count == 0 and (prefs.email_reminders_enabled or prefs.notifications_enabled):
                create_reminder_for_occurrence(
                    db,
                    user=user,
                    occurrence=occ,
                    offset_minutes=prefs.default_reminder_offset_minutes,
                    reminder_type="pre_start",
                    channel=prefs.default_reminder_channel or "both",
                    commit=False,
                )
    except ImportError:
        pass

    proposal.status = "approved"
    proposal.approved_at = datetime.now(timezone.utc)

    record_audit_event(
        db,
        user_id=user.id,
        event_type="schedule.proposal_approved",
        entity_type="schedule_proposal",
        entity_id=proposal.id,
        actor=actor,
        metadata={"applied_changes": len(proposal.proposed_changes)},
    )
    db.commit()
    db.refresh(proposal)
    return ScheduleProposalOut.model_validate(proposal)


def reject_proposal(
    db: Session, user: User, proposal_id: str, *, actor: str = "user"
) -> ScheduleProposalOut:
    """Reject a proposal without modifying the existing schedule (TC-11, BR-09)."""
    proposal = _get_owned_proposal(db, user, proposal_id)
    if proposal.status != "pending":
        raise AppError(
            code="PROPOSAL_ALREADY_PROCESSED",
            message=f"Proposal is already '{proposal.status}'.",
            status_code=status.HTTP_409_CONFLICT,
        )
    proposal.status = "rejected"
    proposal.rejected_at = datetime.now(timezone.utc)
    record_audit_event(
        db,
        user_id=user.id,
        event_type="schedule.proposal_rejected",
        entity_type="schedule_proposal",
        entity_id=proposal.id,
        actor=actor,
    )
    db.commit()
    db.refresh(proposal)
    return ScheduleProposalOut.model_validate(proposal)


def find_reschedule_options(
    db: Session,
    user: User,
    occurrence_id: str,
    payload: RescheduleOptionsRequest,
    *,
    actor: str = "user",
) -> RescheduleOptionsOut:
    occ = db.scalar(
        select(TaskOccurrence)
        .options(selectinload(TaskOccurrence.task))
        .where(and_(TaskOccurrence.id == occurrence_id, TaskOccurrence.user_id == user.id))
    )
    if not occ or not occ.task:
        exists_other = db.scalar(
            select(TaskOccurrence.id).where(TaskOccurrence.id == occurrence_id)
        )
        if exists_other:
            raise AppError(
                code="FORBIDDEN",
                message="You do not have permission to access this occurrence.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        raise AppError(
            code="OCCURRENCE_NOT_FOUND",
            message="Task occurrence not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    if occ.is_fixed:
        return RescheduleOptionsOut(
            occurrence_id=occ.id,
            task_id=occ.task_id,
            task_title=occ.task.title,
            duration_minutes=occ.task.estimated_minutes,
            candidate_slots=[],
            conflicts=[
                ConflictOut(
                    conflict_type="fixed_commitment_collision",
                    message=(
                        f"'{occ.task.title}' is marked as a fixed commitment (BR-03). "
                        "Unlock it first if you want to reschedule it."
                    ),
                    involved_ids=[occ.id],
                )
            ],
            proposal=None,
        )

    prefs = get_or_create_preferences(db, user)
    tz = ZoneInfo(user.timezone or "UTC")
    now_utc = datetime.now(timezone.utc)
    duration_minutes = payload.duration_minutes or max(
        5, int((occ.scheduled_end - occ.scheduled_start).total_seconds() // 60)
    )
    start_day = payload.preferred_date or max(
        datetime.now(tz).date(), occ.scheduled_start.astimezone(tz).date()
    )

    candidate_slots: list[TimeSlotOut] = []
    conflicts: list[ConflictOut] = []

    for offset in range(payload.search_days):
        day = start_day + timedelta(days=offset)
        _, _, _, existing_items, blocks = _collect_day_data(db, user, day)
        work_start, work_end = day_work_window_utc(
            day, prefs.workday_start, prefs.workday_end, user.timezone or "UTC"
        )

        busy: list[TimeInterval] = []
        for item in existing_items:
            if item.occurrence_id == occ.id:
                continue
            if item.occurrence and item.occurrence.occurrence_status not in ("cancelled", "skipped"):
                busy.append(
                    TimeInterval(
                        start=item.start_time,
                        end=item.end_time,
                        label=item.occurrence.task.title if item.occurrence.task else "Task",
                        item_id=item.occurrence_id,
                    )
                )
        for b in blocks:
            if b.block_type in ("unavailable", "fixed_commitment"):
                busy.append(
                    TimeInterval(start=b.start_time, end=b.end_time, label=b.title, item_id=b.id)
                )

        # Avoid recommending slots in the past if searching today; align to next 15m
        earliest = work_start
        if day == datetime.now(tz).date() and now_utc > work_start:
            minute_ceil = ((now_utc.minute // 15) + 1) * 15
            aligned = now_utc.replace(minute=0, second=0, microsecond=0) + timedelta(minutes=minute_ceil)
            earliest = max(work_start, aligned)

        free_slots = compute_free_slots(
            window_start=work_start,
            window_end=work_end,
            busy_intervals=busy,
            min_duration_minutes=duration_minutes,
            earliest_start=earliest,
        )
        for slot in free_slots:
            end_fit = slot.start + timedelta(minutes=duration_minutes)
            if end_fit <= slot.end:
                candidate_slots.append(
                    TimeSlotOut(
                        start_time=slot.start,
                        end_time=end_fit,
                        duration_minutes=duration_minutes,
                        label=f"{day.isoformat()} ({slot.start.astimezone(tz).strftime('%H:%M')} - {end_fit.astimezone(tz).strftime('%H:%M')})",
                    )
                )
                if len(candidate_slots) >= 5:
                    break
        if len(candidate_slots) >= 5:
            break

    proposal_out: ScheduleProposalOut | None = None
    if not candidate_slots:
        conflicts.append(
            ConflictOut(
                conflict_type="insufficient_time",
                message=(
                    f"No {duration_minutes}-minute free slot found across the next "
                    f"{payload.search_days} day(s) within your working hours."
                ),
                involved_ids=[occ.id],
            )
        )
    elif payload.create_proposal:
        best = candidate_slots[0]
        change = {
            "action": "reschedule_occurrence",
            "task_id": occ.task_id,
            "task_title": occ.task.title,
            "occurrence_id": occ.id,
            "previous_start": occ.scheduled_start.isoformat(),
            "previous_end": occ.scheduled_end.isoformat(),
            "proposed_start": best.start_time.isoformat(),
            "proposed_end": best.end_time.isoformat(),
            "priority": occ.task.priority,
            "reason": payload.reason
            or f"Suggested earliest conflict-free recovery slot ({best.label}).",
        }
        proposal = ScheduleProposal(
            user_id=user.id,
            proposal_type="reschedule",
            target_date=best.start_time.astimezone(tz).date().isoformat(),
            rationale=(
                f"Proposed moving '{occ.task.title}' to {best.label} "
                f"(validated against existing commitments and working hours)."
            ),
            proposed_changes=[change],
            conflicts=[],
            status="pending",
        )
        db.add(proposal)
        record_audit_event(
            db,
            user_id=user.id,
            event_type="schedule.reschedule_proposal_created",
            entity_type="schedule_proposal",
            entity_id=proposal.id,
            actor=actor,
            metadata={"occurrence_id": occ.id, "proposed_start": best.start_time.isoformat()},
        )
        db.commit()
        db.refresh(proposal)
        proposal_out = ScheduleProposalOut.model_validate(proposal)

    return RescheduleOptionsOut(
        occurrence_id=occ.id,
        task_id=occ.task_id,
        task_title=occ.task.title,
        duration_minutes=duration_minutes,
        candidate_slots=candidate_slots,
        conflicts=conflicts,
        proposal=proposal_out,
    )
