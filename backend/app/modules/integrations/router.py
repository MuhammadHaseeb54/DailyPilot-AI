"""Mockable External Calendar Integration Adapter & Endpoints (Section 14.9 & 17).

Stores OAuth tokens encrypted at rest via Fernet (`core.security.encrypt_secret`).
When `CALENDAR_PROVIDER_MODE=mock`, provides deterministic busy-period synchronization
and explicit failure-retry simulation without inventing live Google credentials.
"""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import encrypt_secret
from app.database.models import AvailabilityBlock, CalendarConnection, User
from app.database.session import get_db
from app.modules.auth.dependencies import get_current_user

router = APIRouter(prefix="/integrations/calendar", tags=["External Integrations"])


class CalendarConnectRequest(BaseModel):
    provider: str = Field(default="google", max_length=32)
    external_account_email: EmailStr
    access_token: str = Field(..., min_length=4)
    refresh_token: str | None = None
    scopes: str = "calendar.readonly"


class CalendarConnectionOut(BaseModel):
    id: str
    provider: str
    external_account_email: str | None
    scopes: str
    status: str
    last_synced_at: datetime | None
    last_error: str | None
    adapter_mode: str


class CalendarSyncRequest(BaseModel):
    simulate_failure: bool = False


class CalendarSyncResult(BaseModel):
    provider: str
    status: str
    imported_busy_blocks: int
    message: str


@router.get("", response_model=list[CalendarConnectionOut])
def list_connections(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[CalendarConnectionOut]:
    settings = get_settings()
    rows = db.scalars(
        select(CalendarConnection).where(CalendarConnection.user_id == current_user.id)
    ).all()
    return [
        CalendarConnectionOut(
            id=r.id,
            provider=r.provider,
            external_account_email=r.external_account_email,
            scopes=r.scopes,
            status=r.status,
            last_synced_at=r.last_synced_at,
            last_error=r.last_error,
            adapter_mode=settings.CALENDAR_PROVIDER_MODE,
        )
        for r in rows
    ]


@router.post("/connect", response_model=CalendarConnectionOut, status_code=status.HTTP_201_CREATED)
def connect_calendar(
    payload: CalendarConnectRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CalendarConnectionOut:
    settings = get_settings()
    conn = db.scalar(
        select(CalendarConnection).where(
            and_(
                CalendarConnection.user_id == current_user.id,
                CalendarConnection.provider == payload.provider,
            )
        )
    )
    if conn is None:
        conn = CalendarConnection(
            user_id=current_user.id,
            provider=payload.provider,
        )
        db.add(conn)

    conn.external_account_email = str(payload.external_account_email)
    conn.encrypted_access_token = encrypt_secret(payload.access_token)
    conn.encrypted_refresh_token = (
        encrypt_secret(payload.refresh_token) if payload.refresh_token else None
    )
    conn.scopes = payload.scopes
    conn.status = "connected"
    conn.last_error = None

    record_audit_event(
        db,
        user_id=current_user.id,
        event_type="integration.calendar_connected",
        entity_type="calendar_connection",
        entity_id=conn.id,
        metadata={"provider": payload.provider, "mode": settings.CALENDAR_PROVIDER_MODE},
    )
    db.commit()
    db.refresh(conn)
    return CalendarConnectionOut(
        id=conn.id,
        provider=conn.provider,
        external_account_email=conn.external_account_email,
        scopes=conn.scopes,
        status=conn.status,
        last_synced_at=conn.last_synced_at,
        last_error=conn.last_error,
        adapter_mode=settings.CALENDAR_PROVIDER_MODE,
    )


@router.post("/{provider}/sync", response_model=CalendarSyncResult)
def sync_calendar(
    provider: str,
    payload: CalendarSyncRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CalendarSyncResult:
    settings = get_settings()
    conn = db.scalar(
        select(CalendarConnection).where(
            and_(
                CalendarConnection.user_id == current_user.id,
                CalendarConnection.provider == provider,
            )
        )
    )
    if not conn or conn.status == "disconnected":
        raise AppError(
            code="CALENDAR_NOT_CONNECTED",
            message=f"No active '{provider}' calendar connection found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    if payload and payload.simulate_failure:
        conn.status = "error"
        conn.last_error = "Simulated external calendar provider timeout. Please retry."
        db.commit()
        raise AppError(
            code="CALENDAR_SYNC_FAILED",
            message=conn.last_error,
            status_code=status.HTTP_502_BAD_GATEWAY,
        )

    if settings.CALENDAR_PROVIDER_MODE != "mock" and not settings.GOOGLE_CLIENT_ID:
        raise AppError(
            code="CALENDAR_PROVIDER_UNCONFIGURED",
            message="Live Google Calendar credentials are not configured; use CALENDAR_PROVIDER_MODE=mock.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )

    # Mockable adapter imports one deterministic busy slot tomorrow if not already imported
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).date()
    ext_id = f"mock-{provider}-{tomorrow.isoformat()}-standup"
    existing = db.scalar(
        select(AvailabilityBlock).where(
            and_(
                AvailabilityBlock.user_id == current_user.id,
                AvailabilityBlock.external_event_id == ext_id,
            )
        )
    )
    imported = 0
    if not existing:
        start_dt = datetime(tomorrow.year, tomorrow.month, tomorrow.day, 12, 0, tzinfo=timezone.utc)
        end_dt = start_dt + timedelta(minutes=30)
        db.add(
            AvailabilityBlock(
                user_id=current_user.id,
                title=f"External Calendar Event ({provider.title()})",
                block_type="fixed_commitment",
                start_time=start_dt,
                end_time=end_dt,
                source=f"{provider}_calendar_mock",
                external_event_id=ext_id,
            )
        )
        imported = 1

    conn.status = "connected"
    conn.last_error = None
    conn.last_synced_at = datetime.now(timezone.utc)
    db.commit()
    return CalendarSyncResult(
        provider=provider,
        status="synced",
        imported_busy_blocks=imported,
        message=(
            f"Synchronized using {settings.CALENDAR_PROVIDER_MODE} calendar adapter "
            f"({imported} new busy block imported)."
        ),
    )


@router.delete("/{provider}")
def disconnect_calendar(
    provider: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    conn = db.scalar(
        select(CalendarConnection).where(
            and_(
                CalendarConnection.user_id == current_user.id,
                CalendarConnection.provider == provider,
            )
        )
    )
    if not conn:
        raise AppError(
            code="CALENDAR_NOT_CONNECTED",
            message=f"No '{provider}' calendar connection found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    db.delete(conn)
    record_audit_event(
        db,
        user_id=current_user.id,
        event_type="integration.calendar_disconnected",
        entity_type="calendar_connection",
        entity_id=conn.id,
        metadata={"provider": provider},
    )
    db.commit()
    return {"status": "disconnected", "provider": provider}
