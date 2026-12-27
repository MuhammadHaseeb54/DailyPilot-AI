from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.rate_limit import enforce_rate_limit
from app.database.session import get_db
from app.modules.auth.dependencies import get_current_token_payload
from app.modules.auth.schemas import (
    AuthTokenResponse,
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
)
from app.modules.auth.service import login_user, logout_user, refresh_session, register_user

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    settings = get_settings()
    enforce_rate_limit(request, "auth_register", settings.RATE_LIMIT_AUTH_PER_MINUTE)
    return register_user(db, payload)


@router.post("/login", response_model=AuthTokenResponse)
def login(
    payload: LoginRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    settings = get_settings()
    enforce_rate_limit(request, "auth_login", settings.RATE_LIMIT_AUTH_PER_MINUTE)
    return login_user(db, payload)


@router.post("/refresh", response_model=AuthTokenResponse)
def refresh(
    payload: RefreshRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    settings = get_settings()
    enforce_rate_limit(request, "auth_refresh", settings.RATE_LIMIT_AUTH_PER_MINUTE * 2)
    return refresh_session(db, payload.refresh_token)


@router.post("/logout", status_code=status.HTTP_200_OK)
def logout(
    payload: LogoutRequest | None = None,
    token_payload: dict = Depends(get_current_token_payload),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    logout_user(
        db,
        access_payload=token_payload,
        refresh_token=payload.refresh_token if payload else None,
    )
    return {"status": "logged_out"}
