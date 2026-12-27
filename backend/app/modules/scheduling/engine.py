"""Deterministic Smart Scheduling Engine for DayPilot AI.

Strictly separated from the AI/LLM module (Section 11 & 15.3):
- Evaluates priority, deadline, estimated duration, working hours, breaks/buffers,
  fixed commitments, and existing schedule conflicts.
- Never modifies fixed commitments without explicit approval (BR-03).
- Never forces an unrealistic schedule when no free time is available; returns
  structured conflict explanations instead (Section 9.5 & 17).
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

PRIORITY_WEIGHTS: dict[str, int] = {
    "urgent": 4,
    "high": 3,
    "medium": 2,
    "low": 1,
}


@dataclass(frozen=True)
class TimeInterval:
    start: datetime
    end: datetime
    label: str = ""
    item_id: str = ""
    is_fixed: bool = False


@dataclass(frozen=True)
class SchedulableTask:
    task_id: str
    title: str
    priority: str
    estimated_minutes: int
    due_at: datetime | None
    created_at: datetime
    occurrence_id: str | None = None
    previous_start: datetime | None = None
    previous_end: datetime | None = None


@dataclass(frozen=True)
class PlannedPlacement:
    task_id: str
    task_title: str
    priority: str
    occurrence_id: str | None
    previous_start: datetime | None
    previous_end: datetime | None
    proposed_start: datetime
    proposed_end: datetime
    reason: str


@dataclass(frozen=True)
class EngineConflict:
    conflict_type: str
    message: str
    involved_ids: list[str]


def parse_hhmm(hhmm: str) -> time:
    parts = hhmm.split(":")
    return time(hour=int(parts[0]), minute=int(parts[1]))


def day_work_window_utc(
    target_day: date,
    workday_start_hhmm: str,
    workday_end_hhmm: str,
    tz_name: str,
) -> tuple[datetime, datetime]:
    tz = ZoneInfo(tz_name or "UTC")
    start_t = parse_hhmm(workday_start_hhmm)
    end_t = parse_hhmm(workday_end_hhmm)
    local_start = datetime.combine(target_day, start_t, tzinfo=tz)
    local_end = datetime.combine(target_day, end_t, tzinfo=tz)
    if local_end <= local_start:
        local_end = local_start + timedelta(hours=8)
    return local_start.astimezone(timezone.utc), local_end.astimezone(timezone.utc)


def detect_overlaps(intervals: list[TimeInterval]) -> list[EngineConflict]:
    sorted_items = sorted(intervals, key=lambda x: (x.start, x.end))
    conflicts: list[EngineConflict] = []
    for i in range(len(sorted_items)):
        a = sorted_items[i]
        for j in range(i + 1, len(sorted_items)):
            b = sorted_items[j]
            if b.start < a.end:
                conflicts.append(
                    EngineConflict(
                        conflict_type="overlap",
                        message=(
                            f"Conflict detected: '{a.label}' overlaps with '{b.label}' "
                            f"between {b.start.isoformat()} and {min(a.end, b.end).isoformat()}."
                        ),
                        involved_ids=[x for x in (a.item_id, b.item_id) if x],
                    )
                )
            else:
                break
    return conflicts


def merge_intervals(intervals: list[TimeInterval]) -> list[tuple[datetime, datetime]]:
    if not intervals:
        return []
    ordered = sorted(intervals, key=lambda x: (x.start, x.end))
    merged: list[tuple[datetime, datetime]] = [(ordered[0].start, ordered[0].end)]
    for iv in ordered[1:]:
        prev_s, prev_e = merged[-1]
        if iv.start <= prev_e:
            merged[-1] = (prev_s, max(prev_e, iv.end))
        else:
            merged.append((iv.start, iv.end))
    return merged


def compute_free_slots(
    window_start: datetime,
    window_end: datetime,
    busy_intervals: list[TimeInterval],
    *,
    min_duration_minutes: int = 15,
    earliest_start: datetime | None = None,
) -> list[TimeInterval]:
    eff_start = max(window_start, earliest_start) if earliest_start else window_start
    if eff_start >= window_end:
        return []

    clipped = [
        TimeInterval(start=max(iv.start, eff_start), end=min(iv.end, window_end))
        for iv in busy_intervals
        if iv.end > eff_start and iv.start < window_end
    ]
    merged_busy = merge_intervals(clipped)

    free: list[TimeInterval] = []
    cursor = eff_start
    for b_start, b_end in merged_busy:
        if b_start > cursor:
            gap_mins = int((b_start - cursor).total_seconds() // 60)
            if gap_mins >= min_duration_minutes:
                free.append(TimeInterval(start=cursor, end=b_start, label="Available slot"))
        cursor = max(cursor, b_end)

    if cursor < window_end:
        gap_mins = int((window_end - cursor).total_seconds() // 60)
        if gap_mins >= min_duration_minutes:
            free.append(TimeInterval(start=cursor, end=window_end, label="Available slot"))
    return free


def _task_sort_key(task: SchedulableTask):
    weight = PRIORITY_WEIGHTS.get(task.priority, 2)
    far_future = datetime(9999, 12, 31, tzinfo=timezone.utc)
    due = task.due_at if task.due_at is not None else far_future
    return (-weight, due, task.created_at)


def generate_daily_plan(
    *,
    window_start: datetime,
    window_end: datetime,
    busy_intervals: list[TimeInterval],
    candidate_tasks: list[SchedulableTask],
    break_buffer_minutes: int = 15,
    earliest_start: datetime | None = None,
) -> tuple[list[PlannedPlacement], list[EngineConflict]]:
    """Deterministically schedule candidate tasks into free time slots."""
    placements: list[PlannedPlacement] = []
    conflicts: list[EngineConflict] = detect_overlaps(busy_intervals)

    current_busy = list(busy_intervals)
    ordered_tasks = sorted(candidate_tasks, key=_task_sort_key)

    for task in ordered_tasks:
        duration = timedelta(minutes=task.estimated_minutes)
        free_slots = compute_free_slots(
            window_start=window_start,
            window_end=window_end,
            busy_intervals=current_busy,
            min_duration_minutes=task.estimated_minutes,
            earliest_start=earliest_start,
        )

        placed = False
        for slot in free_slots:
            proposed_start = slot.start
            proposed_end = proposed_start + duration
            if proposed_end <= slot.end:
                # Check deadline feasibility
                if task.due_at and proposed_end > task.due_at:
                    conflicts.append(
                        EngineConflict(
                            conflict_type="past_deadline",
                            message=(
                                f"Task '{task.title}' could only be placed after its deadline "
                                f"({task.due_at.isoformat()})."
                            ),
                            involved_ids=[task.task_id],
                        )
                    )
                reason = (
                    f"Prioritized ({task.priority}) and placed in an available "
                    f"{task.estimated_minutes}-minute window respecting breaks and commitments."
                )
                placements.append(
                    PlannedPlacement(
                        task_id=task.task_id,
                        task_title=task.title,
                        priority=task.priority,
                        occurrence_id=task.occurrence_id,
                        previous_start=task.previous_start,
                        previous_end=task.previous_end,
                        proposed_start=proposed_start,
                        proposed_end=proposed_end,
                        reason=reason,
                    )
                )
                # Reserve slot + break buffer so next task doesn't crowd back-to-back
                buffer_end = min(window_end, proposed_end + timedelta(minutes=break_buffer_minutes))
                current_busy.append(
                    TimeInterval(
                        start=proposed_start,
                        end=buffer_end,
                        label=task.title,
                        item_id=task.task_id,
                    )
                )
                placed = True
                break

        if not placed:
            conflicts.append(
                EngineConflict(
                    conflict_type="insufficient_time",
                    message=(
                        f"No contiguous {task.estimated_minutes}-minute free slot is available "
                        f"for '{task.title}'. Consider adjusting priorities, deadlines, or duration."
                    ),
                    involved_ids=[task.task_id],
                )
            )

    return placements, conflicts


def validate_proposed_changes_against_fixed(
    proposed_changes: list[dict],
    fixed_intervals: list[TimeInterval],
) -> list[EngineConflict]:
    """Backend validation gate (BR-02, BR-03, BR-08): verify proposed slots are valid and do not collide with fixed commitments."""
    conflicts: list[EngineConflict] = []
    parsed_new: list[TimeInterval] = []

    for change in proposed_changes:
        p_start = datetime.fromisoformat(str(change["proposed_start"]))
        p_end = datetime.fromisoformat(str(change["proposed_end"]))
        if p_start.tzinfo is None:
            p_start = p_start.replace(tzinfo=timezone.utc)
        if p_end.tzinfo is None:
            p_end = p_end.replace(tzinfo=timezone.utc)
        if p_end <= p_start:
            conflicts.append(
                EngineConflict(
                    conflict_type="invalid_window",
                    message=f"Proposed slot for '{change.get('task_title', 'task')}' has end <= start.",
                    involved_ids=[str(change.get("task_id", ""))],
                )
            )
            continue

        for fixed in fixed_intervals:
            # Skip self if rescheduling same occurrence (only if explicitly unlocked)
            if fixed.item_id and fixed.item_id == change.get("occurrence_id"):
                if fixed.is_fixed:
                    conflicts.append(
                        EngineConflict(
                            conflict_type="fixed_commitment_collision",
                            message=f"Fixed commitment '{fixed.label}' cannot be moved without unlocking.",
                            involved_ids=[fixed.item_id],
                        )
                    )
                continue
            if p_start < fixed.end and p_end > fixed.start:
                conflicts.append(
                    EngineConflict(
                        conflict_type="fixed_commitment_collision",
                        message=(
                            f"Proposed slot for '{change.get('task_title', 'task')}' overlaps "
                            f"fixed commitment '{fixed.label}'."
                        ),
                        involved_ids=[str(change.get("task_id", "")), fixed.item_id],
                    )
                )

        parsed_new.append(
            TimeInterval(
                start=p_start,
                end=p_end,
                label=str(change.get("task_title", "task")),
                item_id=str(change.get("task_id", "")),
            )
        )

    conflicts.extend(detect_overlaps(parsed_new))
    return conflicts
