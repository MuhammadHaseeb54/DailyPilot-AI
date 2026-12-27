from pydantic import BaseModel, Field


class OutcomeBreakdown(BaseModel):
    completed_user_confirmation: int = 0
    completed_with_evidence: int = 0
    partially_completed: int = 0
    explicitly_missed: int = 0
    skipped: int = 0
    no_response: int = 0
    planned_pending: int = 0


class DailyInsightOut(BaseModel):
    date: str
    timezone: str
    total_scheduled: int
    completed_count: int
    partial_count: int
    missed_count: int
    skipped_count: int
    no_response_count: int
    completion_rate: float
    outcome_breakdown: OutcomeBreakdown
    recommendations: list[str] = Field(default_factory=list)


class DailyTrendPoint(BaseModel):
    date: str
    scheduled: int
    completed: int
    missed: int
    completion_rate: float


class WeeklyInsightOut(BaseModel):
    start_date: str
    end_date: str
    timezone: str
    total_scheduled: int
    total_completed: int
    total_partial: int
    total_missed: int
    total_no_response: int
    completion_rate: float
    consistency_streak_days: int
    daily_trends: list[DailyTrendPoint]
    top_missed_reasons: list[dict]
    recommendations: list[str]


class CompletionRateOut(BaseModel):
    period_days: int
    total_occurrences: int
    completed_total: int
    completion_rate: float
    outcome_breakdown: OutcomeBreakdown


class MissedTasksInsightOut(BaseModel):
    period_days: int
    total_missed: int
    total_no_response: int
    reason_distribution: list[dict]
    recent_missed: list[dict]
    recommendations: list[str]
