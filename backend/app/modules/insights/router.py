from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database.models import User
from app.database.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.insights.schemas import (
    CompletionRateOut,
    DailyInsightOut,
    MissedTasksInsightOut,
    WeeklyInsightOut,
)
from app.modules.insights.service import (
    get_completion_rate,
    get_daily_insights,
    get_missed_tasks_insights,
    get_weekly_insights,
)

router = APIRouter(prefix="/insights", tags=["Analytics & Insights"])


@router.get("/daily", response_model=DailyInsightOut)
def insights_daily(
    target_date: date | None = Query(default=None, alias="date"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DailyInsightOut:
    return get_daily_insights(db, current_user, target_day=target_date)


@router.get("/weekly", response_model=WeeklyInsightOut)
def insights_weekly(
    start_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WeeklyInsightOut:
    return get_weekly_insights(db, current_user, start_day=start_date)


@router.get("/completion-rate", response_model=CompletionRateOut)
def insights_completion_rate(
    days: int = Query(default=7, ge=1, le=90),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CompletionRateOut:
    return get_completion_rate(db, current_user, days=days)


@router.get("/missed-tasks", response_model=MissedTasksInsightOut)
def insights_missed_tasks(
    days: int = Query(default=30, ge=1, le=365),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MissedTasksInsightOut:
    return get_missed_tasks_insights(db, current_user, days=days)
