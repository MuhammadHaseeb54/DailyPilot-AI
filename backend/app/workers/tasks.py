from app.database.session import SessionLocal
from app.modules.reminders.service import dispatch_due_notification_jobs
from app.workers.celery_app import celery_app


@celery_app.task(name="app.workers.tasks.dispatch_due_reminders_task")
def dispatch_due_reminders_task() -> dict[str, int]:
    db = SessionLocal()
    try:
        return dispatch_due_notification_jobs(db)
    finally:
        db.close()


@celery_app.task(name="app.workers.tasks.detect_unanswered_checkins_task")
def detect_unanswered_checkins_task() -> dict[str, int]:
    from app.modules.checkins.service import detect_unanswered_occurrences

    db = SessionLocal()
    try:
        return detect_unanswered_occurrences(db)
    finally:
        db.close()
