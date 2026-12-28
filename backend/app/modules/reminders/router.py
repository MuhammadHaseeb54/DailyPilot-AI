from datetime import datetime

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database.models import User
from app.database.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.reminders.schemas import (
    ReminderCreate,
    ReminderOut,
    ReminderUpdate,
    SnoozeRequest,
    TestEmailReminderOut,
)
from app.modules.reminders.service import (
    create_reminder,
    delete_reminder,
    dispatch_due_notification_jobs,
    list_reminders,
    send_test_reminder_email,
    snooze_reminder,
    update_reminder,
)

router = APIRouter(prefix="/reminders", tags=["Reminders"])


@router.post("", response_model=ReminderOut, status_code=status.HTTP_201_CREATED)
def post_reminder(
    payload: ReminderCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReminderOut:
    return create_reminder(db, current_user, payload)


@router.get("", response_model=list[ReminderOut])
def get_reminders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReminderOut]:
    return list_reminders(db, current_user)


@router.patch("/{reminder_id}", response_model=ReminderOut)
def patch_reminder(
    reminder_id: str,
    payload: ReminderUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReminderOut:
    return update_reminder(db, current_user, reminder_id, payload)


@router.delete("/{reminder_id}")
def remove_reminder(
    reminder_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    return delete_reminder(db, current_user, reminder_id)


@router.post("/{reminder_id}/snooze", response_model=ReminderOut)
def post_snooze_reminder(
    reminder_id: str,
    payload: SnoozeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReminderOut:
    return snooze_reminder(db, current_user, reminder_id, payload)


@router.post("/dispatch-due")
def trigger_dispatch_due(
    as_of: datetime | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    return dispatch_due_notification_jobs(db, user_id=current_user.id, as_of=as_of)


@router.post("/test-email", response_model=TestEmailReminderOut)
def trigger_test_email(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TestEmailReminderOut:
    return send_test_reminder_email(db, current_user)
