from celery import Celery

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "daypilot_workers",
    broker="memory://" if settings.USE_IN_MEMORY_BROKER else settings.CELERY_BROKER_URL,
    backend="cache+memory://" if settings.USE_IN_MEMORY_BROKER else settings.CELERY_RESULT_BACKEND,
    include=["app.workers.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_always_eager=settings.USE_IN_MEMORY_BROKER,
    beat_schedule={
        "dispatch-due-reminders-every-minute": {
            "task": "app.workers.tasks.dispatch_due_reminders_task",
            "schedule": 60.0,
        },
        "detect-unanswered-checkins-every-5-minutes": {
            "task": "app.workers.tasks.detect_unanswered_checkins_task",
            "schedule": 300.0,
        },
    },
)
