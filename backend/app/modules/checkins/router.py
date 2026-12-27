from datetime import datetime

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.database.models import User
from app.database.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.checkins.schemas import CheckInCreate, CheckInOut, EvidenceFileOut
from app.modules.checkins.service import (
    detect_unanswered_occurrences,
    list_occurrence_check_ins,
    list_user_check_ins,
    submit_check_in,
    upload_check_in_evidence,
)

router = APIRouter(tags=["Check-ins & Accountability"])


@router.post(
    "/occurrences/{occurrence_id}/check-ins",
    response_model=CheckInOut,
    status_code=status.HTTP_201_CREATED,
)
def post_occurrence_check_in(
    occurrence_id: str,
    payload: CheckInCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CheckInOut:
    return submit_check_in(db, current_user, occurrence_id, payload)


@router.get("/occurrences/{occurrence_id}/check-ins", response_model=list[CheckInOut])
def get_occurrence_check_ins(
    occurrence_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CheckInOut]:
    return list_occurrence_check_ins(db, current_user, occurrence_id)


@router.get("/check-ins", response_model=list[CheckInOut])
def get_user_check_ins(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CheckInOut]:
    return list_user_check_ins(db, current_user, limit=limit)


@router.post(
    "/check-ins/{check_in_id}/evidence",
    response_model=EvidenceFileOut,
    status_code=status.HTTP_201_CREATED,
)
async def post_check_in_evidence(
    check_in_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EvidenceFileOut:
    return await upload_check_in_evidence(db, current_user, check_in_id, file)


@router.post("/check-ins/detect-unanswered")
def post_detect_unanswered(
    as_of: datetime | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    return detect_unanswered_occurrences(db, user_id=current_user.id, as_of=as_of)
