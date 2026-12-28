from functools import lru_cache
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "DayPilot AI"
    APP_VERSION: str = "1.0.0"
    ENVIRONMENT: Literal["development", "staging", "production", "test"] = "development"
    DEBUG: bool = True
    API_V1_PREFIX: str = "/api/v1"
    CORS_ORIGINS: str = "http://localhost:8081,http://localhost:19006,http://localhost:3000"

    # Database
    DATABASE_URL: str = "sqlite:///./daypilot_dev.db"

    # Redis & Celery
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/1"
    USE_IN_MEMORY_BROKER: bool = True

    # Security
    JWT_SECRET_KEY: str = "daypilot-dev-only-change-in-production-32bytes"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    TOKEN_ENCRYPTION_KEY: str = ""

    # Rate Limiting
    RATE_LIMIT_AUTH_PER_MINUTE: int = 10
    RATE_LIMIT_API_PER_MINUTE: int = 120
    RATE_LIMIT_ENABLED: bool = True

    # AI Provider
    AI_PROVIDER_MODE: Literal["auto", "openai", "mock"] = "auto"
    AI_PROVIDER_API_KEY: str = ""
    AI_PROVIDER_BASE_URL: str = "https://api.openai.com/v1"
    AI_MODEL: str = "gpt-4o-mini"
    AI_REQUEST_TIMEOUT_SECONDS: int = 20

    # Push Notifications
    PUSH_PROVIDER_MODE: Literal["mock", "expo"] = "mock"
    EXPO_PUSH_ACCESS_TOKEN: str = ""

    # Email Reminders (SMTP, Resend HTTPS API, Brevo HTTPS API, or mockable local adapter)
    EMAIL_PROVIDER_MODE: Literal["mock", "smtp", "resend", "brevo"] = "mock"
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_USE_TLS: bool = True
    SMTP_FROM_EMAIL: str = ""
    SMTP_FROM_NAME: str = "DayPilot AI"
    RESEND_API_KEY: str = ""
    BREVO_API_KEY: str = ""

    # Optional Calendar Sync
    CALENDAR_PROVIDER_MODE: Literal["mock", "google"] = "mock"
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""

    # Evidence Storage
    EVIDENCE_STORAGE_DIR: str = "./storage/evidence"
    EVIDENCE_MAX_BYTES: int = 5 * 1024 * 1024

    @field_validator("CORS_ORIGINS")
    @classmethod
    def normalize_cors(cls, v: str) -> str:
        return v.strip()

    @property
    def effective_database_url(self) -> str:
        import os

        url = self.DATABASE_URL.strip()
        if os.environ.get("VERCEL") == "1" and url.startswith("sqlite:///./"):
            return "sqlite:////tmp/daypilot.db"
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+psycopg://", 1)
        if url.startswith("postgresql://") and "+psycopg" not in url:
            return url.replace("postgresql://", "postgresql+psycopg://", 1)
        return url

    @property
    def effective_evidence_dir(self) -> str:
        import os

        if os.environ.get("VERCEL") == "1" and self.EVIDENCE_STORAGE_DIR.startswith("./"):
            return "/tmp/evidence"
        return self.EVIDENCE_STORAGE_DIR

    @property
    def cors_origin_list(self) -> list[str]:
        if not self.CORS_ORIGINS:
            return []
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
