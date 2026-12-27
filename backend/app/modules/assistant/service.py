from datetime import datetime, timezone

from fastapi import status
from sqlalchemy import and_, select
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import AppError
from app.database.models import AssistantConversation, AssistantMessage, User
from app.modules.assistant.llm_adapter import ai_adapter
from app.modules.assistant.schemas import (
    AssistantMessageOut,
    AssistantMessageRequest,
    AssistantReplyOut,
    ConversationDetailOut,
    ConversationSummaryOut,
    ToolExecutionSummary,
)


def send_assistant_message(
    db: Session, user: User, payload: AssistantMessageRequest
) -> AssistantReplyOut:
    if payload.conversation_id:
        conv = db.scalar(
            select(AssistantConversation)
            .options(selectinload(AssistantConversation.messages))
            .where(
                and_(
                    AssistantConversation.id == payload.conversation_id,
                    AssistantConversation.user_id == user.id,
                )
            )
        )
        if not conv:
            raise AppError(
                code="CONVERSATION_NOT_FOUND",
                message="Assistant conversation not found.",
                status_code=status.HTTP_404_NOT_FOUND,
            )
    else:
        title = payload.message.strip()[:80]
        conv = AssistantConversation(user_id=user.id, title=title)
        db.add(conv)
        db.flush()
        conv.messages = []

    history = [
        {"role": m.role, "content": m.content}
        for m in conv.messages
        if m.role in ("user", "assistant")
    ]

    user_msg = AssistantMessage(
        conversation_id=conv.id,
        user_id=user.id,
        role="user",
        content=payload.message.strip(),
    )
    db.add(user_msg)
    db.flush()

    turn = ai_adapter.run_turn(
        db,
        user,
        payload.message.strip(),
        history,
        simulate_unavailable=payload.simulate_provider_unavailable,
    )

    proposal_id = turn.proposal.get("id") if isinstance(turn.proposal, dict) else None
    assistant_msg = AssistantMessage(
        conversation_id=conv.id,
        user_id=user.id,
        role="assistant",
        content=turn.reply,
        tool_calls_json=turn.tool_executions or None,
        proposal_id=proposal_id,
    )
    db.add(assistant_msg)
    conv.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(assistant_msg)

    return AssistantReplyOut(
        conversation_id=conv.id,
        reply=turn.reply,
        provider_used=turn.provider_used,
        tool_executions=[ToolExecutionSummary(**te) for te in turn.tool_executions],
        proposal=turn.proposal,
        needs_clarification=turn.needs_clarification,
        clarifying_questions=turn.clarifying_questions,
        message=AssistantMessageOut.model_validate(assistant_msg),
    )


def list_conversations(db: Session, user: User) -> list[ConversationSummaryOut]:
    convs = db.scalars(
        select(AssistantConversation)
        .options(selectinload(AssistantConversation.messages))
        .where(AssistantConversation.user_id == user.id)
        .order_by(AssistantConversation.updated_at.desc())
    ).all()
    return [
        ConversationSummaryOut(
            id=c.id,
            title=c.title,
            created_at=c.created_at,
            updated_at=c.updated_at,
            message_count=len(c.messages),
        )
        for c in convs
    ]


def get_conversation_detail(
    db: Session, user: User, conversation_id: str
) -> ConversationDetailOut:
    conv = db.scalar(
        select(AssistantConversation)
        .options(selectinload(AssistantConversation.messages))
        .where(
            and_(
                AssistantConversation.id == conversation_id,
                AssistantConversation.user_id == user.id,
            )
        )
    )
    if not conv:
        raise AppError(
            code="CONVERSATION_NOT_FOUND",
            message="Assistant conversation not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    return ConversationDetailOut(
        id=conv.id,
        title=conv.title,
        created_at=conv.created_at,
        updated_at=conv.updated_at,
        messages=[AssistantMessageOut.model_validate(m) for m in conv.messages],
    )
