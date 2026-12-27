from datetime import date, datetime

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.database.models import User
from app.database.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.scheduling.schemas import (
    AvailabilityBlockCreate,
    AvailabilityBlockOut,
    DayScheduleOut,
    PlanScheduleRequest,
    RescheduleOptionsOut,
    RescheduleOptionsRequest,
    ScheduleProposalOut,
    WeekScheduleOut,
)
from app.modules.scheduling.service import (
    approve_proposal,
    create_availability_block,
    delete_availability_block,
    find_reschedule_options,
    generate_schedule_proposal,
    get_day_schedule,
    get_week_schedule,
    list_availability_blocks,
    list_proposals,
    reject_proposal,
)

router = APIRouter(tags=["Scheduling"])


@router.get("/schedule/day", response_model=DayScheduleOut)
def schedule_day(
    target_date: date | None = Query(default=None, alias="date"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DayScheduleOut:
    return get_day_schedule(db, current_user, target_date)


@router.get("/schedule/week", response_model=WeekScheduleOut)
def schedule_week(
    start_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WeekScheduleOut:
    return get_week_schedule(db, current_user, start_date)


@router.post("/schedule/plan", response_model=ScheduleProposalOut, status_code=status.HTTP_201_CREATED)
def schedule_plan(
    payload: PlanScheduleRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ScheduleProposalOut:
    return generate_schedule_proposal(db, current_user, payload)


@router.get("/schedule/proposals", response_model=list[ScheduleProposalOut])
def schedule_proposals(
    status_filter: str | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ScheduleProposalOut]:
    return list_proposals(db, current_user, status_filter=status_filter)


@router.post("/schedule/proposals/{proposal_id}/approve", response_model=ScheduleProposalOut)
def schedule_proposal_approve(
    proposal_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ScheduleProposalOut:
    return approve_proposal(db, current_user, proposal_id)


@router.post("/schedule/proposals/{proposal_id}/reject", response_model=ScheduleProposalOut)
def schedule_proposal_reject(
    proposal_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ScheduleProposalOut:
    return reject_proposal(db, current_user, proposal_id)


@router.post("/occurrences/{occurrence_id}/reschedule-options", response_model=RescheduleOptionsOut)
def occurrence_reschedule_options(
    occurrence_id: str,
    payload: RescheduleOptionsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RescheduleOptionsOut:
    return find_reschedule_options(db, current_user, occurrence_id, payload)


@router.get("/schedule/availability", response_model=list[AvailabilityBlockOut])
def get_availability(
    start: datetime | None = Query(default=None),
    end: datetime | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AvailabilityBlockOut]:
    return list_availability_blocks(db, current_user, start=start, end=end)


@router.post(
    "/schedule/availability",
    response_model=AvailabilityBlockOut,
    status_code=status.HTTP_201_CREATED,
)
def post_availability(
    payload: AvailabilityBlockCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AvailabilityBlockOut:
    return create_availability_block(db, current_user, payload)


@router.delete("/schedule/availability/{block_id}")
def remove_availability(
    block_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    return delete_availability_block(db, current_user, block_id)
