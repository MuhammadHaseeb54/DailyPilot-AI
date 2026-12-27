from datetime import datetime, timezone

from fastapi import status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.security import (
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.database.models import RevokedToken, User, UserPreference
from app.modules.auth.schemas import AuthTokenResponse, LoginRequest, RegisterRequest, UserSummary


def _issue_tokens(user: User) -> AuthTokenResponse:
    settings = get_settings()
    access_token, _, _ = create_access_token(user.id)
    refresh_token, _, _ = create_refresh_token(user.id)
    return AuthTokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserSummary.model_validate(user),
    )


def register_user(db: Session, payload: RegisterRequest) -> AuthTokenResponse:
    email_normalized = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == email_normalized))
    if existing:
        raise AppError(
            code="EMAIL_ALREADY_EXISTS",
            message="An account with this email already exists.",
            status_code=status.HTTP_409_CONFLICT,
        )

    user = User(
        email=email_normalized,
        password_hash=hash_password(payload.password),
        display_name=payload.display_name.strip(),
        timezone=payload.timezone,
    )
    db.add(user)
    db.flush()

    prefs = UserPreference(user_id=user.id)
    db.add(prefs)

    record_audit_event(
        db,
        user_id=user.id,
        event_type="user.registered",
        entity_type="user",
        entity_id=user.id,
        metadata={"timezone": user.timezone},
    )
    db.commit()
    db.refresh(user)
    return _issue_tokens(user)


def login_user(db: Session, payload: LoginRequest) -> AuthTokenResponse:
    email_normalized = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email_normalized))
    if not user or not verify_password(payload.password, user.password_hash):
        raise AppError(
            code="INVALID_CREDENTIALS",
            message="Invalid email or password.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    if not user.is_active:
        raise AppError(
            code="ACCOUNT_DISABLED",
            message="This account is inactive.",
            status_code=status.HTTP_403_FORBIDDEN,
        )

    record_audit_event(
        db,
        user_id=user.id,
        event_type="user.logged_in",
        entity_type="user",
        entity_id=user.id,
    )
    db.commit()
    return _issue_tokens(user)


def _revoke_token_payload(db: Session, payload: dict) -> None:
    jti = payload.get("jti")
    sub = payload.get("sub")
    token_type = payload.get("type", "access")
    exp_ts = payload.get("exp")
    if not jti or not sub:
        return
    if db.get(RevokedToken, jti) is not None:
        return
    expires_at = (
        datetime.fromtimestamp(exp_ts, tz=timezone.utc)
        if exp_ts
        else datetime.now(timezone.utc)
    )
    db.add(
        RevokedToken(
            jti=jti,
            user_id=sub,
            token_type=token_type,
            expires_at=expires_at,
        )
    )


def refresh_session(db: Session, refresh_token: str) -> AuthTokenResponse:
    try:
        payload = decode_token(refresh_token)
    except ValueError as exc:
        raise AppError(
            code="INVALID_REFRESH_TOKEN",
            message=str(exc),
            status_code=status.HTTP_401_UNAUTHORIZED,
        ) from exc

    if payload.get("type") != "refresh":
        raise AppError(
            code="INVALID_TOKEN_TYPE",
            message="Expected a refresh token.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    jti = payload.get("jti")
    if jti and db.get(RevokedToken, jti) is not None:
        raise AppError(
            code="TOKEN_REVOKED",
            message="Refresh token has been revoked.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    user = db.get(User, payload.get("sub"))
    if not user or not user.is_active:
        raise AppError(
            code="USER_NOT_FOUND",
            message="User account not found.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    # Rotate refresh token by revoking the old one
    _revoke_token_payload(db, payload)
    db.commit()
    return _issue_tokens(user)


def logout_user(
    db: Session,
    *,
    access_payload: dict,
    refresh_token: str | None = None,
) -> None:
    _revoke_token_payload(db, access_payload)
    if refresh_token:
        try:
            refresh_payload = decode_token(refresh_token)
            if refresh_payload.get("sub") == access_payload.get("sub"):
                _revoke_token_payload(db, refresh_payload)
        except ValueError:
            pass

    record_audit_event(
        db,
        user_id=access_payload.get("sub"),
        event_type="user.logged_out",
        entity_type="user",
        entity_id=access_payload.get("sub"),
    )
    db.commit()
