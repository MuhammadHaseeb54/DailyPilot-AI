from collections import Counter
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy import and_, select
from sqlalchemy.orm import Session, selectinload

from app.database.models import CheckIn, TaskOccurrence, User
from app.modules.insights.schemas import (
    CompletionRateOut,
    DailyInsightOut,
    DailyTrendPoint,
    MissedTasksInsightOut,
    OutcomeBreakdown,
    WeeklyInsightOut,
)


def _classify_occurrences(occurrences: list[TaskOccurrence]) -> OutcomeBreakdown:
    breakdown = OutcomeBreakdown()
    for occ in occurrences:
        if occ.occurrence_status == "cancelled":
            continue
        latest_ci = (
            max(occ.check_ins, key=lambda c: c.reported_at) if occ.check_ins else None
        )
        if latest_ci:
            if latest_ci.outcome == "completed":
                if latest_ci.verification_level == "evidence_attached":
                    breakdown.completed_with_evidence += 1
                else:
                    breakdown.completed_user_confirmation += 1
            elif latest_ci.outcome == "partially_completed":
                breakdown.partially_completed += 1
            elif latest_ci.outcome == "missed":
                breakdown.explicitly_missed += 1
            elif latest_ci.outcome == "skipped":
                breakdown.skipped += 1
            elif latest_ci.outcome == "no_response":
                breakdown.no_response += 1
        else:
            if occ.occurrence_status == "completed":
                breakdown.completed_user_confirmation += 1
            elif occ.occurrence_status == "partially_completed":
                breakdown.partially_completed += 1
            elif occ.occurrence_status == "missed":
                breakdown.explicitly_missed += 1
            elif occ.occurrence_status == "skipped":
                breakdown.skipped += 1
            else:
                breakdown.planned_pending += 1
    return breakdown


def _recommendations_from_stats(
    completion_rate: float,
    breakdown: OutcomeBreakdown,
    reason_counts: Counter[str],
) -> list[str]:
    recs: list[str] = []
    if breakdown.no_response > 0:
        recs.append(
            f"{breakdown.no_response} task(s) received no check-in response. "
            "Enable follow-up check-in reminders or adjust quiet hours so check-ins arrive at a convenient time."
        )
    if reason_counts:
        top_reason, count = reason_counts.most_common(1)[0]
        if top_reason == "underestimated_duration":
            recs.append(
                f"Duration underestimation caused {count} incomplete task(s). "
                "Add a 25% buffer to task duration estimates."
            )
        elif top_reason == "unexpected_commitment":
            recs.append(
                f"Unexpected commitments disrupted {count} task(s). "
                "Reserve a daily 60-minute buffer block for unplanned work."
            )
        elif top_reason == "distraction_procrastination":
            recs.append(
                f"Distractions affected {count} task(s). "
                "Break large tasks into 30–45 minute focused sessions."
            )
        else:
            recs.append(
                f"Most frequent missed-task factor: '{top_reason}' ({count} occurrence(s)). "
                "Review your daily workload and shift lower-priority items earlier or later."
            )
    if completion_rate >= 80.0 and (
        breakdown.completed_user_confirmation + breakdown.completed_with_evidence
    ) > 0:
        recs.append("Strong consistency! Your current daily schedule density is realistic.")
    elif completion_rate < 50.0 and (
        breakdown.explicitly_missed + breakdown.partially_completed + breakdown.no_response
    ) > 0:
        recs.append(
            "Completion rate is below 50%. Try scheduling fewer high-priority tasks per day with wider breaks."
        )
    if not recs:
        recs.append("Log check-ins consistently to unlock personalized scheduling recommendations.")
    return recs


def _load_window_occurrences(
    db: Session, user: User, start_utc: datetime, end_utc: datetime
) -> list[TaskOccurrence]:
    return list(
        db.scalars(
            select(TaskOccurrence)
            .options(selectinload(TaskOccurrence.check_ins), selectinload(TaskOccurrence.task))
            .where(
                and_(
                    TaskOccurrence.user_id == user.id,
                    TaskOccurrence.occurrence_status != "cancelled",
                    TaskOccurrence.scheduled_start >= start_utc,
                    TaskOccurrence.scheduled_start < end_utc,
                )
            )
            .order_by(TaskOccurrence.scheduled_start.asc())
        ).all()
    )


def get_daily_insights(db: Session, user: User, target_day: date | None = None) -> DailyInsightOut:
    tz = ZoneInfo(user.timezone or "UTC")
    day = target_day or datetime.now(tz).date()
    day_start = datetime(day.year, day.month, day.day, 0, 0, 0, tzinfo=tz).astimezone(timezone.utc)
    day_end = day_start + timedelta(days=1)

    occs = _load_window_occurrences(db, user, day_start, day_end)
    breakdown = _classify_occurrences(occs)
    completed = breakdown.completed_user_confirmation + breakdown.completed_with_evidence
    total = len(occs)
    rate = round((completed / total) * 100.0, 1) if total > 0 else 0.0

    reasons: Counter[str] = Counter()
    for o in occs:
        for c in o.check_ins:
            if c.outcome in ("missed", "partially_completed") and c.reason_code:
                reasons[c.reason_code] += 1

    return DailyInsightOut(
        date=day.isoformat(),
        timezone=user.timezone or "UTC",
        total_scheduled=total,
        completed_count=completed,
        partial_count=breakdown.partially_completed,
        missed_count=breakdown.explicitly_missed,
        skipped_count=breakdown.skipped,
        no_response_count=breakdown.no_response,
        completion_rate=rate,
        outcome_breakdown=breakdown,
        recommendations=_recommendations_from_stats(rate, breakdown, reasons),
    )


def get_weekly_insights(
    db: Session, user: User, start_day: date | None = None
) -> WeeklyInsightOut:
    tz = ZoneInfo(user.timezone or "UTC")
    today = datetime.now(tz).date()
    start = start_day or (today - timedelta(days=6))
    end = start + timedelta(days=6)

    trends: list[DailyTrendPoint] = []
    all_occs: list[TaskOccurrence] = []
    streak = 0
    best_streak = 0

    for offset in range(7):
        d = start + timedelta(days=offset)
        d_start = datetime(d.year, d.month, d.day, 0, 0, 0, tzinfo=tz).astimezone(timezone.utc)
        d_end = d_start + timedelta(days=1)
        day_occs = _load_window_occurrences(db, user, d_start, d_end)
        all_occs.extend(day_occs)

        bd = _classify_occurrences(day_occs)
        comp = bd.completed_user_confirmation + bd.completed_with_evidence
        missed = bd.explicitly_missed + bd.no_response
        tot = len(day_occs)
        rate = round((comp / tot) * 100.0, 1) if tot > 0 else 0.0
        trends.append(
            DailyTrendPoint(
                date=d.isoformat(),
                scheduled=tot,
                completed=comp,
                missed=missed,
                completion_rate=rate,
            )
        )
        if comp > 0:
            streak += 1
            best_streak = max(best_streak, streak)
        else:
            streak = 0

    total_bd = _classify_occurrences(all_occs)
    total_completed = total_bd.completed_user_confirmation + total_bd.completed_with_evidence
    total_scheduled = len(all_occs)
    overall_rate = (
        round((total_completed / total_scheduled) * 100.0, 1) if total_scheduled > 0 else 0.0
    )

    reasons: Counter[str] = Counter()
    for o in all_occs:
        for c in o.check_ins:
            if c.outcome in ("missed", "partially_completed") and c.reason_code:
                reasons[c.reason_code] += 1

    top_reasons = [{"reason_code": k, "count": v} for k, v in reasons.most_common(5)]

    return WeeklyInsightOut(
        start_date=start.isoformat(),
        end_date=end.isoformat(),
        timezone=user.timezone or "UTC",
        total_scheduled=total_scheduled,
        total_completed=total_completed,
        total_partial=total_bd.partially_completed,
        total_missed=total_bd.explicitly_missed,
        total_no_response=total_bd.no_response,
        completion_rate=overall_rate,
        consistency_streak_days=best_streak,
        daily_trends=trends,
        top_missed_reasons=top_reasons,
        recommendations=_recommendations_from_stats(overall_rate, total_bd, reasons),
    )


def get_completion_rate(db: Session, user: User, days: int = 7) -> CompletionRateOut:
    now = datetime.now(timezone.utc)
    start = now - timedelta(days=days)
    occs = _load_window_occurrences(db, user, start, now + timedelta(days=1))
    bd = _classify_occurrences(occs)
    completed = bd.completed_user_confirmation + bd.completed_with_evidence
    total = len(occs)
    rate = round((completed / total) * 100.0, 1) if total > 0 else 0.0
    return CompletionRateOut(
        period_days=days,
        total_occurrences=total,
        completed_total=completed,
        completion_rate=rate,
        outcome_breakdown=bd,
    )


def get_missed_tasks_insights(db: Session, user: User, days: int = 30) -> MissedTasksInsightOut:
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = db.scalars(
        select(CheckIn)
        .options(selectinload(CheckIn.occurrence).selectinload(TaskOccurrence.task))
        .where(
            and_(
                CheckIn.user_id == user.id,
                CheckIn.reported_at >= since,
                CheckIn.outcome.in_(["missed", "no_response", "partially_completed"]),
            )
        )
        .order_by(CheckIn.reported_at.desc())
    ).all()

    reasons: Counter[str] = Counter()
    total_missed = 0
    total_no_response = 0
    recent: list[dict] = []

    for ci in rows:
        if ci.outcome == "missed":
            total_missed += 1
        elif ci.outcome == "no_response":
            total_no_response += 1
        if ci.reason_code:
            reasons[ci.reason_code] += 1
        task_title = (
            ci.occurrence.task.title if ci.occurrence and ci.occurrence.task else "Unknown Task"
        )
        recent.append(
            {
                "check_in_id": ci.id,
                "occurrence_id": ci.occurrence_id,
                "task_title": task_title,
                "outcome": ci.outcome,
                "reason_code": ci.reason_code,
                "note": ci.note,
                "reported_at": ci.reported_at.isoformat(),
            }
        )

    bd = OutcomeBreakdown(explicitly_missed=total_missed, no_response=total_no_response)
    return MissedTasksInsightOut(
        period_days=days,
        total_missed=total_missed,
        total_no_response=total_no_response,
        reason_distribution=[{"reason_code": k, "count": v} for k, v in reasons.most_common(10)],
        recent_missed=recent[:20],
        recommendations=_recommendations_from_stats(0.0, bd, reasons),
    )
