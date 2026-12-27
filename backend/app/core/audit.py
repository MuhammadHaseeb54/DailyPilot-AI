from typing import Any

from sqlalchemy.orm import Session

from app.database.models import AuditEvent


def record_audit_event(
    db: Session,
    *,
    user_id: str | None,
    event_type: str,
    entity_type: str,
    entity_id: str | None = None,
    actor: str = "user",
    metadata: dict[str, Any] | None = None,
) -> AuditEvent:
    event = AuditEvent(
        user_id=user_id,
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id,
        actor=actor,
        metadata_json=metadata or {},
    )
    db.add(event)
    return event
