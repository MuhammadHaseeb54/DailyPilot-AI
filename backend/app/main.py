import asyncio
import os
import time
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.exceptions import (
    AppError,
    app_error_handler,
    http_exception_handler,
    validation_exception_handler,
)
from app.core.logging import configure_logging, get_logger, metrics
from app.database import Base  # noqa: F401 - ensures all models are registered
from app.database.session import SessionLocal, engine

configure_logging()
logger = get_logger("daypilot.api")


async def _local_reminder_loop() -> None:
    """In local dev (without Celery Beat), dispatch due push/email reminders every 60 seconds."""
    from app.modules.reminders.service import dispatch_due_notification_jobs

    while True:
        await asyncio.sleep(60)
        try:
            db = SessionLocal()
            try:
                dispatch_due_notification_jobs(db)
            finally:
                db.close()
        except Exception as exc:
            logger.warning(
                "Local reminder loop iteration error",
                extra={"extra_fields": {"error": str(exc)}},
            )


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    is_vercel = os.environ.get("VERCEL") == "1"
    if is_vercel:
        # Ensure schema exists on serverless cold start (for Postgres or ephemeral /tmp SQLite)
        Base.metadata.create_all(bind=engine)
    logger.info(
        "Starting DayPilot AI backend",
        extra={
            "extra_fields": {
                "environment": settings.ENVIRONMENT,
                "version": settings.APP_VERSION,
                "vercel": is_vercel,
            }
        },
    )
    bg_task = None
    if settings.USE_IN_MEMORY_BROKER and settings.ENVIRONMENT != "test" and not is_vercel:
        bg_task = asyncio.create_task(_local_reminder_loop())
    yield
    if bg_task is not None:
        bg_task.cancel()
        with suppress(asyncio.CancelledError):
            await bg_task
    logger.info("Shutting down DayPilot AI backend")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description=(
            "DayPilot AI — Personal AI Daily Planner & Accountability Agent API. "
            "Supports task management, deterministic smart scheduling, reminders, "
            "accountability check-ins, controlled AI assistant tool-calling, and productivity analytics."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list or ["*"],
        allow_origin_regex=r"https://.*\.vercel\.app",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def request_logging_middleware(request: Request, call_next):
        start = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        metrics.record_request(elapsed_ms, response.status_code)
        logger.info(
            "HTTP request processed",
            extra={
                "extra_fields": {
                    "method": request.method,
                    "path": request.url.path,
                    "status_code": response.status_code,
                    "latency_ms": round(elapsed_ms, 2),
                }
            },
        )
        return response

    app.add_exception_handler(AppError, app_error_handler)
    app.add_exception_handler(HTTPException, http_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)

    @app.get("/health", tags=["Operations"])
    def health() -> dict[str, str]:
        return {"status": "ok", "service": settings.APP_NAME, "version": settings.APP_VERSION}

    @app.get("/health/ready", tags=["Operations"])
    def readiness() -> dict[str, object]:
        db_ok = False
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            db_ok = True
        except Exception:
            db_ok = False
        return {
            "status": "ready" if db_ok else "degraded",
            "database": "ok" if db_ok else "unreachable",
            "broker_mode": "in_memory" if settings.USE_IN_MEMORY_BROKER else "redis",
            "ai_mode": settings.AI_PROVIDER_MODE,
            "push_mode": settings.PUSH_PROVIDER_MODE,
            "email_mode": settings.EMAIL_PROVIDER_MODE,
        }

    @app.get("/health/metrics", tags=["Operations"])
    def health_metrics() -> dict[str, object]:
        return metrics.snapshot()

    app.include_router(api_router, prefix=settings.API_V1_PREFIX)
    return app


app = create_app()
