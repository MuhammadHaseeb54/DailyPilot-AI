"""Controlled AI Agent Tools (Section 15.5 & 16.3).

Every tool:
- Is strictly scoped to the authenticated `user`.
- Delegates to validated backend domain services (never executes raw SQL or system commands).
- Enforces the user approval gate for schedule mutations (`propose_schedule` and `reschedule_task`
  only create PENDING proposals; `apply_schedule_proposal` requires `user_confirmed=True`).
"""

from datetime import date, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.core.audit import record_audit_event
from app.database.models import User
from app.modules.checkins.schemas import CheckInCreate
from app.modules.checkins.service import submit_check_in
from app.modules.insights.service import get_daily_insights, get_weekly_insights
from app.modules.scheduling.schemas import PlanScheduleRequest, RescheduleOptionsRequest
from app.modules.scheduling.service import (
    approve_proposal,
    find_reschedule_options,
    generate_schedule_proposal,
    get_day_schedule,
)
from app.modules.tasks.schemas import TaskCreate
from app.modules.tasks.service import create_task, list_tasks

OPENAI_TOOL_DEFINITIONS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "create_task",
            "description": "Create a personal task for the authenticated user.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "description": {"type": "string"},
                    "category": {"type": "string"},
                    "priority": {"type": "string", "enum": ["low", "medium", "high", "urgent"]},
                    "estimated_minutes": {"type": "integer", "minimum": 5, "maximum": 720},
                    "due_at": {"type": "string", "description": "Optional ISO-8601 datetime"},
                },
                "required": ["title"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_tasks",
            "description": "Retrieve the authenticated user's tasks, optionally filtered by status or priority.",
            "parameters": {
                "type": "object",
                "properties": {
                    "status": {"type": "string"},
                    "priority": {"type": "string"},
                    "search": {"type": "string"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_day_schedule",
            "description": "Retrieve the user's daily schedule, free slots, and detected conflicts.",
            "parameters": {
                "type": "object",
                "properties": {
                    "date": {"type": "string", "description": "YYYY-MM-DD date string"},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_schedule",
            "description": "Run the deterministic scheduling engine to create a PENDING schedule proposal requiring user approval.",
            "parameters": {
                "type": "object",
                "properties": {
                    "target_date": {"type": "string", "description": "YYYY-MM-DD date string"},
                    "task_ids": {"type": "array", "items": {"type": "string"}},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "reschedule_task",
            "description": "Calculate valid conflict-free alternative slots for a task occurrence and create a PENDING reschedule proposal.",
            "parameters": {
                "type": "object",
                "properties": {
                    "occurrence_id": {"type": "string"},
                    "preferred_date": {"type": "string", "description": "YYYY-MM-DD"},
                    "reason": {"type": "string"},
                },
                "required": ["occurrence_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "apply_schedule_proposal",
            "description": "Apply a pending schedule proposal ONLY when the user explicitly confirmed approval.",
            "parameters": {
                "type": "object",
                "properties": {
                    "proposal_id": {"type": "string"},
                    "user_confirmed": {"type": "boolean"},
                },
                "required": ["proposal_id", "user_confirmed"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "record_check_in",
            "description": "Record a user-submitted task check-in outcome (completed, partially_completed, missed, skipped).",
            "parameters": {
                "type": "object",
                "properties": {
                    "occurrence_id": {"type": "string"},
                    "outcome": {
                        "type": "string",
                        "enum": ["completed", "partially_completed", "missed", "skipped"],
                    },
                    "reason_code": {"type": "string"},
                    "note": {"type": "string"},
                    "request_reschedule": {"type": "boolean"},
                },
                "required": ["occurrence_id", "outcome"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_productivity_insights",
            "description": "Retrieve accurate daily or weekly productivity analytics from stored records.",
            "parameters": {
                "type": "object",
                "properties": {
                    "period": {"type": "string", "enum": ["daily", "weekly"]},
                    "date": {"type": "string", "description": "YYYY-MM-DD"},
                },
            },
        },
    },
]

ALLOWED_TOOLS = {t["function"]["name"] for t in OPENAI_TOOL_DEFINITIONS}


def execute_controlled_tool(
    db: Session,
    user: User,
    tool_name: str,
    arguments: dict[str, Any],
) -> dict[str, Any]:
    if tool_name not in ALLOWED_TOOLS:
        record_audit_event(
            db,
            user_id=user.id,
            event_type="assistant.tool_rejected",
            entity_type="assistant",
            actor="ai_agent",
            metadata={"tool_name": tool_name},
        )
        db.commit()
        return {"error": f"Tool '{tool_name}' is not permitted."}

    if tool_name == "create_task":
        due_dt = datetime.fromisoformat(arguments["due_at"]) if arguments.get("due_at") else None
        created = create_task(
            db,
            user,
            TaskCreate(
                title=str(arguments["title"]),
                description=arguments.get("description"),
                category=str(arguments.get("category") or "General"),
                priority=str(arguments.get("priority") or "medium"),  # type: ignore[arg-type]
                estimated_minutes=int(arguments.get("estimated_minutes") or 30),
                due_at=due_dt,
            ),
        )
        result = {"task_id": created.id, "title": created.title, "estimated_minutes": created.estimated_minutes, "priority": created.priority}

    elif tool_name == "list_tasks":
        tasks = list_tasks(
            db,
            user,
            status_filter=arguments.get("status"),
            priority_filter=arguments.get("priority"),
            search=arguments.get("search"),
        )
        result = {
            "count": len(tasks),
            "tasks": [
                {
                    "id": t.id,
                    "title": t.title,
                    "priority": t.priority,
                    "status": t.status,
                    "estimated_minutes": t.estimated_minutes,
                    "occurrence_ids": [o.id for o in t.occurrences],
                }
                for t in tasks[:20]
            ],
        }

    elif tool_name == "get_day_schedule":
        target = date.fromisoformat(arguments["date"]) if arguments.get("date") else None
        sched = get_day_schedule(db, user, target_day=target)
        result = sched.model_dump(mode="json")

    elif tool_name == "propose_schedule":
        target = date.fromisoformat(arguments["target_date"]) if arguments.get("target_date") else None
        proposal = generate_schedule_proposal(
            db,
            user,
            PlanScheduleRequest(
                target_date=target,
                task_ids=arguments.get("task_ids"),
            ),
            actor="ai_agent",
        )
        result = {"proposal": proposal.model_dump(mode="json")}

    elif tool_name == "reschedule_task":
        pref_date = (
            date.fromisoformat(arguments["preferred_date"])
            if arguments.get("preferred_date")
            else None
        )
        opts = find_reschedule_options(
            db,
            user,
            str(arguments["occurrence_id"]),
            RescheduleOptionsRequest(
                preferred_date=pref_date,
                create_proposal=True,
                reason=arguments.get("reason"),
            ),
            actor="ai_agent",
        )
        result = opts.model_dump(mode="json")

    elif tool_name == "apply_schedule_proposal":
        if not arguments.get("user_confirmed", False):
            return {
                "error": "User confirmation is required before applying a schedule proposal (BR-08/BR-09)."
            }
        approved = approve_proposal(
            db, user, str(arguments["proposal_id"]), actor="ai_agent"
        )
        result = {"proposal": approved.model_dump(mode="json")}

    elif tool_name == "record_check_in":
        ci = submit_check_in(
            db,
            user,
            str(arguments["occurrence_id"]),
            CheckInCreate(
                outcome=arguments["outcome"],
                reason_code=arguments.get("reason_code"),
                note=arguments.get("note"),
                request_reschedule=bool(arguments.get("request_reschedule", False)),
            ),
            actor="ai_agent",
        )
        result = ci.model_dump(mode="json")

    elif tool_name == "get_productivity_insights":
        period = arguments.get("period", "weekly")
        d = date.fromisoformat(arguments["date"]) if arguments.get("date") else None
        if period == "daily":
            result = get_daily_insights(db, user, target_day=d).model_dump(mode="json")
        else:
            result = get_weekly_insights(db, user, start_day=d).model_dump(mode="json")
    else:
        result = {"error": "Unsupported tool"}

    record_audit_event(
        db,
        user_id=user.id,
        event_type=f"assistant.tool.{tool_name}",
        entity_type="assistant",
        actor="ai_agent",
        metadata={"tool_name": tool_name},
    )
    db.commit()
    return result
