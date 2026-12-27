from fastapi import Depends, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.security import decode_token
from app.database.models import RevokedToken, User
from app.database.session import get_db

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_token_payload(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> dict:
    if credentials is None or not credentials.credentials:
        raise AppError(
            code="AUTHENTICATION_REQUIRED",
            message="Missing bearer authentication token.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    try:
        payload = decode_token(credentials.credentials)
    except ValueError as exc:
        raise AppError(
            code="INVALID_TOKEN",
            message=str(exc),
            status_code=status.HTTP_401_UNAUTHORIZED,
        ) from exc

    if payload.get("type") != "access":
        raise AppError(
            code="INVALID_TOKEN_TYPE",
            message="Expected an access token.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )

    jti = payload.get("jti")
    if jti and db.get(RevokedToken, jti) is not None:
        raise AppError(
            code="TOKEN_REVOKED",
            message="Authentication token has been revoked.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    return payload


def get_current_user(
    payload: dict = Depends(get_current_token_payload),
    db: Session = Depends(get_db),
) -> User:
    user_id = payload.get("sub")
    user = db.get(User, user_id) if user_id else None
    if not user or not user.is_active:
        raise AppError(
            code="USER_NOT_FOUND",
            message="Authenticated user account not found.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    return user
