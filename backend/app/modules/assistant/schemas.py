from datetime import datetime

from pydantic import BaseModel, Field


class AssistantMessageRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    conversation_id: str | None = None
    simulate_provider_unavailable: bool = False


class ToolExecutionSummary(BaseModel):
    tool_name: str
    arguments: dict
    result_summary: dict


class AssistantMessageOut(BaseModel):
    id: str
    role: str
    content: str
    tool_calls_json: list[dict] | None = None
    proposal_id: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AssistantReplyOut(BaseModel):
    conversation_id: str
    reply: str
    provider_used: str
    tool_executions: list[ToolExecutionSummary] = Field(default_factory=list)
    proposal: dict | None = None
    needs_clarification: bool = False
    clarifying_questions: list[str] = Field(default_factory=list)
    message: AssistantMessageOut


class ConversationSummaryOut(BaseModel):
    id: str
    title: str
    created_at: datetime
    updated_at: datetime
    message_count: int = 0


class ConversationDetailOut(BaseModel):
    id: str
    title: str
    created_at: datetime
    updated_at: datetime
    messages: list[AssistantMessageOut]
