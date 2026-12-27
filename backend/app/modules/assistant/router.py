from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database.models import User
from app.database.session import get_db
from app.modules.auth.dependencies import get_current_user
from app.modules.assistant.schemas import (
    AssistantMessageRequest,
    AssistantReplyOut,
    ConversationDetailOut,
    ConversationSummaryOut,
)
from app.modules.assistant.service import (
    get_conversation_detail,
    list_conversations,
    send_assistant_message,
)

router = APIRouter(prefix="/assistant", tags=["AI Assistant"])


@router.post("/messages", response_model=AssistantReplyOut, status_code=status.HTTP_201_CREATED)
def post_assistant_message(
    payload: AssistantMessageRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AssistantReplyOut:
    return send_assistant_message(db, current_user, payload)


@router.get("/conversations", response_model=list[ConversationSummaryOut])
def get_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ConversationSummaryOut]:
    return list_conversations(db, current_user)


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailOut)
def get_conversation(
    conversation_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationDetailOut:
    return get_conversation_detail(db, current_user, conversation_id)
