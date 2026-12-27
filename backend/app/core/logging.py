import json
import logging
import re
import time
from datetime import datetime, timezone
from typing import Any

SENSITIVE_KEYS = {
    "password",
    "password_hash",
    "token",
    "access_token",
    "refresh_token",
    "authorization",
    "api_key",
    "secret",
    "description",
    "notes",
    "note",
}

BEARER_RE = re.compile(r"Bearer\s+[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE)


def redact_value(key: str, value: Any) -> Any:
    if key.lower() in SENSITIVE_KEYS:
        return "[REDACTED]"
    if isinstance(value, str):
        return BEARER_RE.sub("Bearer [REDACTED]", value)
    if isinstance(value, dict):
        return {k: redact_value(k, v) for k, v in value.items()}
    if isinstance(value, list):
        return [redact_value(key, item) for item in value]
    return value


class StructuredJsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        log_data: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": BEARER_RE.sub("Bearer [REDACTED]", record.getMessage()),
        }
        extra_fields = getattr(record, "extra_fields", None)
        if isinstance(extra_fields, dict):
            for k, v in extra_fields.items():
                log_data[k] = redact_value(k, v)
        if record.exc_info:
            log_data["exception"] = self.formatException(record.exc_info)
        return json.dumps(log_data, default=str)


def configure_logging() -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(StructuredJsonFormatter())
    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(logging.INFO)


def get_logger(name: str) -> logging.Logger:
    return logging.getLogger(name)


class MetricsCollector:
    """In-process lightweight operational metrics collector for /health/metrics."""

    def __init__(self) -> None:
        self.reset()

    def reset(self) -> None:
        self.request_count = 0
        self.error_count = 0
        self.total_latency_ms = 0.0
        self.ai_calls = 0
        self.ai_errors = 0
        self.notifications_sent = 0
        self.notifications_failed = 0
        self.started_at = time.time()

    def record_request(self, latency_ms: float, status_code: int) -> None:
        self.request_count += 1
        self.total_latency_ms += latency_ms
        if status_code >= 500:
            self.error_count += 1

    def snapshot(self) -> dict[str, Any]:
        avg_latency = (
            round(self.total_latency_ms / self.request_count, 2)
            if self.request_count > 0
            else 0.0
        )
        return {
            "uptime_seconds": round(time.time() - self.started_at, 1),
            "request_count": self.request_count,
            "error_count": self.error_count,
            "error_rate": round(self.error_count / self.request_count, 4)
            if self.request_count > 0
            else 0.0,
            "avg_latency_ms": avg_latency,
            "ai_calls": self.ai_calls,
            "ai_errors": self.ai_errors,
            "notifications_sent": self.notifications_sent,
            "notifications_failed": self.notifications_failed,
        }


metrics = MetricsCollector()
