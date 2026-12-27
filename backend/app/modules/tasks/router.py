from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.database.models import User
from app.database.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.tasks.schemas import TaskCreate, TaskOut, TaskUpdate
from app.modules.tasks.service import (
    create_task,
    delete_or_archive_task,
    get_task_by_id,
    get_today_tasks,
    get_upcoming_tasks,
    list_tasks,
    update_task,
)

router = APIRouter(prefix="/tasks", tags=["Tasks"])


@router.get("", response_model=list[TaskOut])
def get_tasks(
    status_filter: str | None = Query(default=None, alias="status"),
    priority: str | None = Query(default=None),
    category: str | None = Query(default=None),
    search: str | None = Query(default=None),
    include_archived: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskOut]:
    return list_tasks(
        db,
        current_user,
        status_filter=status_filter,
        priority_filter=priority,
        category_filter=category,
        search=search,
        include_archived=include_archived,
    )


@router.post("", response_model=TaskOut, status_code=status.HTTP_201_CREATED)
def post_task(
    payload: TaskCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskOut:
    return create_task(db, current_user, payload)


@router.get("/today", response_model=list[TaskOut])
def get_tasks_today(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskOut]:
    return get_today_tasks(db, current_user)


@router.get("/upcoming", response_model=list[TaskOut])
def get_tasks_upcoming(
    days: int = Query(default=7, ge=1, le=90),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskOut]:
    return get_upcoming_tasks(db, current_user, days=days)


@router.get("/{task_id}", response_model=TaskOut)
def get_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskOut:
    return get_task_by_id(db, current_user, task_id)


@router.patch("/{task_id}", response_model=TaskOut)
def patch_task(
    task_id: str,
    payload: TaskUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskOut:
    return update_task(db, current_user, task_id, payload)


@router.delete("/{task_id}")
def delete_task(
    task_id: str,
    hard_delete: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, object]:
    return delete_or_archive_task(db, current_user, task_id, hard_delete=hard_delete)
