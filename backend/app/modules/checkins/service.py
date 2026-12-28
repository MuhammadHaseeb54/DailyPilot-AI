import hashlib
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import UploadFile, status
from sqlalchemy import and_, select
from sqlalchemy.orm import Session, selectinload

from app.core.audit import record_audit_event
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.database.models import (
    CheckIn,
    EvidenceFile,
    NotificationJob,
    TaskOccurrence,
    User,
)
from app.modules.checkins.schemas import CheckInCreate, CheckInOut, EvidenceFileOut
from app.modules.scheduling.schemas import RescheduleOptionsRequest
from app.modules.scheduling.service import find_reschedule_options
from app.modules.users.service import get_or_create_preferences

ALLOWED_EVIDENCE_MIME_TYPES = {
    "image/png",
    "image/jpeg",
    "image/webp",
    "application/pdf",
    "text/plain",
}

SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]")


def _serialize_checkin(ci: CheckIn, reschedule_proposal: dict | None = None) -> CheckInOut:
    occ = ci.occurrence
    task = occ.task if occ else None
    return CheckInOut(
        id=ci.id,
        user_id=ci.user_id,
        occurrence_id=ci.occurrence_id,
        task_id=task.id if task else None,
        task_title=task.title if task else None,
        outcome=ci.outcome,
        reason_code=ci.reason_code,
        note=ci.note,
        completion_percent=ci.completion_percent,
        verification_level=ci.verification_level,
        reported_at=ci.reported_at,
        evidence_files=[EvidenceFileOut.model_validate(e) for e in ci.evidence_files],
        reschedule_proposal=reschedule_proposal,
    )


def submit_check_in(
    db: Session,
    user: User,
    occurrence_id: str,
    payload: CheckInCreate,
    *,
    actor: str = "user",
) -> CheckInOut:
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
                message="You do not have permission to check in on this occurrence.",
                status_code=status.HTTP_403_FORBIDDEN,
            )
        raise AppError(
            code="OCCURRENCE_NOT_FOUND",
            message="Task occurrence not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    # Default completion percentage based on outcome
    if payload.completion_percent is not None:
        pct = payload.completion_percent
    elif payload.outcome == "completed":
        pct = 100
    elif payload.outcome == "partially_completed":
        pct = 50
    else:
        pct = 0

    check_in = CheckIn(
        user_id=user.id,
        occurrence_id=occ.id,
        outcome=payload.outcome,
        reason_code=payload.reason_code,
        note=payload.note,
        completion_percent=pct,
        verification_level="user_confirmation",
    )
    db.add(check_in)

    # Update occurrence and parent task status faithfully (never falsely mark completed per BR-06)
    occ.occurrence_status = payload.outcome
    occ.task.status = payload.outcome

    # Cancel remaining pending reminders for completed/skipped occurrences
    if payload.outcome in ("completed", "skipped"):
        pending_jobs = db.scalars(
            select(NotificationJob).where(
                and_(
                    NotificationJob.occurrence_id == occ.id,
                    NotificationJob.status.in_(["pending", "snoozed", "deferred_quiet_hours"]),
                )
            )
        ).all()
        for job in pending_jobs:
            job.status = "cancelled"

    record_audit_event(
        db,
        user_id=user.id,
        event_type="checkin.submitted",
        entity_type="check_in",
        entity_id=check_in.id,
        actor=actor,
        metadata={
            "occurrence_id": occ.id,
            "outcome": payload.outcome,
            "reason_code": payload.reason_code,
        },
    )
    db.commit()

    proposal_dict: dict | None = None
    if payload.outcome in ("missed", "partially_completed") and payload.request_reschedule:
        opts = find_reschedule_options(
            db,
            user,
            occ.id,
            RescheduleOptionsRequest(
                create_proposal=True,
                reason=f"Recovery after check-in outcome '{payload.outcome}'"
                + (f" (reason: {payload.reason_code})" if payload.reason_code else ""),
            ),
            actor=actor,
        )
        if opts.proposal:
            proposal_dict = opts.proposal.model_dump(mode="json")

    loaded = db.scalar(
        select(CheckIn)
        .options(
            selectinload(CheckIn.evidence_files),
            selectinload(CheckIn.occurrence).selectinload(TaskOccurrence.task),
        )
        .where(CheckIn.id == check_in.id)
    )
    return _serialize_checkin(loaded, reschedule_proposal=proposal_dict)


def list_occurrence_check_ins(db: Session, user: User, occurrence_id: str) -> list[CheckInOut]:
    occ = db.scalar(
        select(TaskOccurrence).where(
            and_(TaskOccurrence.id == occurrence_id, TaskOccurrence.user_id == user.id)
        )
    )
    if not occ:
        raise AppError(
            code="OCCURRENCE_NOT_FOUND",
            message="Task occurrence not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    rows = db.scalars(
        select(CheckIn)
        .options(
            selectinload(CheckIn.evidence_files),
            selectinload(CheckIn.occurrence).selectinload(TaskOccurrence.task),
        )
        .where(and_(CheckIn.occurrence_id == occurrence_id, CheckIn.user_id == user.id))
        .order_by(CheckIn.reported_at.desc())
    ).all()
    return [_serialize_checkin(r) for r in rows]


def list_user_check_ins(db: Session, user: User, limit: int = 50) -> list[CheckInOut]:
    rows = db.scalars(
        select(CheckIn)
        .options(
            selectinload(CheckIn.evidence_files),
            selectinload(CheckIn.occurrence).selectinload(TaskOccurrence.task),
        )
        .where(CheckIn.user_id == user.id)
        .order_by(CheckIn.reported_at.desc())
        .limit(limit)
    ).all()
    return [_serialize_checkin(r) for r in rows]


async def upload_check_in_evidence(
    db: Session, user: User, check_in_id: str, upload: UploadFile
) -> EvidenceFileOut:
    settings = get_settings()
    check_in = db.scalar(
        select(CheckIn).where(and_(CheckIn.id == check_in_id, CheckIn.user_id == user.id))
    )
    if not check_in:
        raise AppError(
            code="CHECKIN_NOT_FOUND",
            message="Check-in record not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    content_type = (upload.content_type or "application/octet-stream").lower()
    if content_type not in ALLOWED_EVIDENCE_MIME_TYPES:
        raise AppError(
            code="UNSUPPORTED_FILE_TYPE",
            message=f"File type '{content_type}' is not allowed for evidence uploads.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )

    raw_bytes = await upload.read()
    if not raw_bytes:
        raise AppError(
            code="EMPTY_FILE",
            message="Uploaded evidence file is empty.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    if len(raw_bytes) > settings.EVIDENCE_MAX_BYTES:
        raise AppError(
            code="FILE_TOO_LARGE",
            message=f"Evidence file exceeds maximum size of {settings.EVIDENCE_MAX_BYTES} bytes.",
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )

    safe_name = SAFE_FILENAME_RE.sub("_", Path(upload.filename or "evidence.bin").name)
    checksum = hashlib.sha256(raw_bytes).hexdigest()

    storage_root = Path(settings.effective_evidence_dir)
    user_dir = storage_root / user.id
    user_dir.mkdir(parents=True, exist_ok=True)
    storage_key = f"{user.id}/{check_in.id}_{checksum[:12]}_{safe_name}"
    dest = storage_root / storage_key
    dest.write_bytes(raw_bytes)

    evidence = EvidenceFile(
        user_id=user.id,
        check_in_id=check_in.id,
        filename=safe_name,
        content_type=content_type,
        size_bytes=len(raw_bytes),
        storage_key=os.fspath(storage_key),
        sha256_checksum=checksum,
    )
    db.add(evidence)

    check_in.verification_level = "evidence_attached"
    record_audit_event(
        db,
        user_id=user.id,
        event_type="checkin.evidence_uploaded",
        entity_type="evidence_file",
        entity_id=evidence.id,
        metadata={"content_type": content_type, "size_bytes": len(raw_bytes)},
    )
    db.commit()
    db.refresh(evidence)
    return EvidenceFileOut.model_validate(evidence)


def detect_unanswered_occurrences(
    db: Session, *, user_id: str | None = None, as_of: datetime | None = None
) -> dict[str, int]:
    """Identify past occurrences with no check-in after grace period (Section 6.2 & 17.1).

    Never marks unanswered tasks as completed; applies explicit user no_response_policy.
    """
    now = as_of or datetime.now(timezone.utc)
    stmt = (
        select(TaskOccurrence)
        .options(selectinload(TaskOccurrence.check_ins), selectinload(TaskOccurrence.task))
        .where(
            and_(
                TaskOccurrence.occurrence_status.in_(["planned", "in_progress"]),
                TaskOccurrence.scheduled_end < now,
            )
        )
    )
    if user_id:
        stmt = stmt.where(TaskOccurrence.user_id == user_id)

    occurrences = db.scalars(stmt).all()
    marked_no_response = 0
    marked_missed = 0

    for occ in occurrences:
        if occ.check_ins:
            continue
        user = db.get(User, occ.user_id)
        if not user:
            continue
        prefs = get_or_create_preferences(db, user)
        grace_deadline = occ.scheduled_end + timedelta(minutes=prefs.checkin_grace_minutes)
        if now < grace_deadline:
            continue

        if prefs.no_response_policy == "mark_missed":
            outcome = "missed"
            occ.occurrence_status = "missed"
            if occ.task:
                occ.task.status = "missed"
            marked_missed += 1
        else:
            outcome = "no_response"
            occ.occurrence_status = "missed"
            marked_no_response += 1

        db.add(
            CheckIn(
                user_id=user.id,
                occurrence_id=occ.id,
                outcome=outcome,
                reason_code="forgot_or_missed_reminder",
                note="Recorded automatically after check-in grace window elapsed with no response.",
                completion_percent=0,
                verification_level="system_timeout",
            )
        )

    db.commit()
    return {"marked_no_response": marked_no_response, "marked_missed": marked_missed}
