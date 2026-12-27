from typing import Any

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database.models import User
from app.database.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.users.schemas import UserProfileOut, UserProfileUpdate
from app.modules.users.service import (
    build_profile_out,
    delete_user_account,
    export_user_data,
    update_user_profile,
)

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserProfileOut)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileOut:
    return build_profile_out(db, current_user)


@router.patch("/me", response_model=UserProfileOut)
def patch_me(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserProfileOut:
    recalc_hook = None
    try:
        from app.modules.reminders.service import recalculate_reminders_for_timezone_change

        recalc_hook = recalculate_reminders_for_timezone_change
    except ImportError:
        recalc_hook = None
    return update_user_profile(db, current_user, payload, on_timezone_change=recalc_hook)


@router.get("/me/export")
def export_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return export_user_data(db, current_user)


@router.delete("/me", status_code=status.HTTP_200_OK)
def delete_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    delete_user_account(db, current_user)
    return {"status": "deleted"}
