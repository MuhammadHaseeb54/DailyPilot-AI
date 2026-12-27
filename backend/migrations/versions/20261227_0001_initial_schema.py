"""Initial DayPilot AI schema covering all 14 core entities plus auth revocation and assistant conversations.

Revision ID: 20261227_0001
Revises:
Create Date: 2026-12-27 18:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.database.types import GUID, JSONType, UTCDateTime

revision: str = "20261227_0001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("password_hash", sa.String(512), nullable=False),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("timezone", sa.String(64), nullable=False, server_default="UTC"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "user_preferences",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("workday_start", sa.String(5), nullable=False, server_default="09:00"),
        sa.Column("workday_end", sa.String(5), nullable=False, server_default="18:00"),
        sa.Column("break_buffer_minutes", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("quiet_hours_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("quiet_hours_start", sa.String(5), nullable=False, server_default="22:00"),
        sa.Column("quiet_hours_end", sa.String(5), nullable=False, server_default="07:00"),
        sa.Column("notifications_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("default_reminder_offset_minutes", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("checkin_grace_minutes", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("no_response_policy", sa.String(32), nullable=False, server_default="mark_no_response"),
        sa.Column("generic_lockscreen_notifications", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("expo_push_token", sa.String(255), nullable=True),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
    )
    op.create_index("ix_user_preferences_user_id", "user_preferences", ["user_id"], unique=True)

    op.create_table(
        "tasks",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("category", sa.String(64), nullable=False, server_default="General"),
        sa.Column("priority", sa.String(16), nullable=False, server_default="medium"),
        sa.Column("status", sa.String(32), nullable=False, server_default="planned"),
        sa.Column("estimated_minutes", sa.Integer(), nullable=False, server_default="30"),
        sa.Column("scheduled_start", UTCDateTime(), nullable=True),
        sa.Column("scheduled_end", UTCDateTime(), nullable=True),
        sa.Column("due_at", UTCDateTime(), nullable=True),
        sa.Column("is_fixed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
        sa.CheckConstraint("estimated_minutes > 0", name="ck_tasks_estimated_minutes_positive"),
    )
    op.create_index("ix_tasks_user_id", "tasks", ["user_id"])
    op.create_index("ix_tasks_user_status", "tasks", ["user_id", "status"])
    op.create_index("ix_tasks_user_due_at", "tasks", ["user_id", "due_at"])

    op.create_table(
        "recurrence_rules",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("task_id", GUID(), sa.ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("frequency", sa.String(16), nullable=False),
        sa.Column("interval", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("days_of_week", JSONType(), nullable=True),
        sa.Column("start_date", UTCDateTime(), nullable=False),
        sa.Column("end_date", UTCDateTime(), nullable=True),
        sa.Column("max_occurrences", sa.Integer(), nullable=True),
        sa.Column("timezone", sa.String(64), nullable=False, server_default="UTC"),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.CheckConstraint("interval >= 1", name="ck_recurrence_interval_positive"),
    )
    op.create_index("ix_recurrence_rules_task_id", "recurrence_rules", ["task_id"], unique=True)

    op.create_table(
        "task_occurrences",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("task_id", GUID(), sa.ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("occurrence_key", sa.String(64), nullable=False),
        sa.Column("scheduled_start", UTCDateTime(), nullable=False),
        sa.Column("scheduled_end", UTCDateTime(), nullable=False),
        sa.Column("occurrence_status", sa.String(32), nullable=False, server_default="planned"),
        sa.Column("is_fixed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
        sa.CheckConstraint("scheduled_end > scheduled_start", name="ck_occurrence_valid_window"),
        sa.UniqueConstraint("task_id", "occurrence_key", name="uq_task_occurrence_key"),
    )
    op.create_index("ix_task_occurrences_task_id", "task_occurrences", ["task_id"])
    op.create_index("ix_task_occurrences_user_id", "task_occurrences", ["user_id"])
    op.create_index("ix_occurrences_user_window", "task_occurrences", ["user_id", "scheduled_start", "scheduled_end"])

    op.create_table(
        "availability_blocks",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("block_type", sa.String(24), nullable=False, server_default="unavailable"),
        sa.Column("start_time", UTCDateTime(), nullable=False),
        sa.Column("end_time", UTCDateTime(), nullable=False),
        sa.Column("source", sa.String(32), nullable=False, server_default="manual"),
        sa.Column("external_event_id", sa.String(255), nullable=True),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.CheckConstraint("end_time > start_time", name="ck_availability_valid_window"),
    )
    op.create_index("ix_availability_blocks_user_id", "availability_blocks", ["user_id"])
    op.create_index("ix_availability_user_window", "availability_blocks", ["user_id", "start_time", "end_time"])

    op.create_table(
        "schedule_items",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("occurrence_id", GUID(), sa.ForeignKey("task_occurrences.id", ondelete="CASCADE"), nullable=False),
        sa.Column("start_time", UTCDateTime(), nullable=False),
        sa.Column("end_time", UTCDateTime(), nullable=False),
        sa.Column("status", sa.String(24), nullable=False, server_default="active"),
        sa.Column("is_locked", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("source", sa.String(32), nullable=False, server_default="manual"),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
        sa.CheckConstraint("end_time > start_time", name="ck_schedule_item_valid_window"),
    )
    op.create_index("ix_schedule_items_user_id", "schedule_items", ["user_id"])
    op.create_index("ix_schedule_items_occurrence_id", "schedule_items", ["occurrence_id"])
    op.create_index("ix_schedule_items_user_window", "schedule_items", ["user_id", "start_time", "end_time"])

    op.create_table(
        "schedule_proposals",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("proposal_type", sa.String(32), nullable=False, server_default="daily_plan"),
        sa.Column("target_date", sa.String(16), nullable=True),
        sa.Column("rationale", sa.Text(), nullable=False),
        sa.Column("proposed_changes", JSONType(), nullable=False),
        sa.Column("conflicts", JSONType(), nullable=False),
        sa.Column("status", sa.String(24), nullable=False, server_default="pending"),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("approved_at", UTCDateTime(), nullable=True),
        sa.Column("rejected_at", UTCDateTime(), nullable=True),
    )
    op.create_index("ix_schedule_proposals_user_id", "schedule_proposals", ["user_id"])
    op.create_index("ix_schedule_proposals_user_status", "schedule_proposals", ["user_id", "status"])

    op.create_table(
        "reminder_rules",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("occurrence_id", GUID(), sa.ForeignKey("task_occurrences.id", ondelete="CASCADE"), nullable=False),
        sa.Column("reminder_type", sa.String(32), nullable=False, server_default="pre_start"),
        sa.Column("offset_minutes", sa.Integer(), nullable=False, server_default="15"),
        sa.Column("channel", sa.String(24), nullable=False, server_default="push"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
    )
    op.create_index("ix_reminder_rules_user_id", "reminder_rules", ["user_id"])
    op.create_index("ix_reminder_rules_occurrence_id", "reminder_rules", ["occurrence_id"])
    op.create_index("ix_reminder_rules_user_active", "reminder_rules", ["user_id", "is_active"])

    op.create_table(
        "notification_jobs",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("reminder_rule_id", GUID(), sa.ForeignKey("reminder_rules.id", ondelete="CASCADE"), nullable=False),
        sa.Column("occurrence_id", GUID(), sa.ForeignKey("task_occurrences.id", ondelete="CASCADE"), nullable=False),
        sa.Column("idempotency_key", sa.String(160), nullable=False, unique=True),
        sa.Column("scheduled_for", UTCDateTime(), nullable=False),
        sa.Column("status", sa.String(24), nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default="3"),
        sa.Column("provider_message_id", sa.String(255), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("payload", JSONType(), nullable=False),
        sa.Column("sent_at", UTCDateTime(), nullable=True),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
    )
    op.create_index("ix_notification_jobs_reminder_rule_id", "notification_jobs", ["reminder_rule_id"])
    op.create_index("ix_notification_jobs_occurrence_id", "notification_jobs", ["occurrence_id"])
    op.create_index("ix_notification_jobs_status_due", "notification_jobs", ["status", "scheduled_for"])
    op.create_index("ix_notification_jobs_user", "notification_jobs", ["user_id", "status"])

    op.create_table(
        "check_ins",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("occurrence_id", GUID(), sa.ForeignKey("task_occurrences.id", ondelete="CASCADE"), nullable=False),
        sa.Column("outcome", sa.String(32), nullable=False),
        sa.Column("reason_code", sa.String(64), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("completion_percent", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("verification_level", sa.String(32), nullable=False, server_default="user_confirmation"),
        sa.Column("reported_at", UTCDateTime(), nullable=False),
    )
    op.create_index("ix_check_ins_user_id", "check_ins", ["user_id"])
    op.create_index("ix_check_ins_occurrence_id", "check_ins", ["occurrence_id"])
    op.create_index("ix_check_ins_user_reported", "check_ins", ["user_id", "reported_at"])

    op.create_table(
        "evidence_files",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("check_in_id", GUID(), sa.ForeignKey("check_ins.id", ondelete="CASCADE"), nullable=False),
        sa.Column("filename", sa.String(255), nullable=False),
        sa.Column("content_type", sa.String(120), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("storage_key", sa.String(512), nullable=False),
        sa.Column("sha256_checksum", sa.String(64), nullable=False),
        sa.Column("uploaded_at", UTCDateTime(), nullable=False),
    )
    op.create_index("ix_evidence_files_user_id", "evidence_files", ["user_id"])
    op.create_index("ix_evidence_files_check_in_id", "evidence_files", ["check_in_id"])

    op.create_table(
        "calendar_connections",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(32), nullable=False, server_default="google"),
        sa.Column("external_account_email", sa.String(255), nullable=True),
        sa.Column("encrypted_access_token", sa.Text(), nullable=True),
        sa.Column("encrypted_refresh_token", sa.Text(), nullable=True),
        sa.Column("scopes", sa.String(512), nullable=False, server_default="calendar.readonly"),
        sa.Column("status", sa.String(24), nullable=False, server_default="connected"),
        sa.Column("last_synced_at", UTCDateTime(), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
        sa.UniqueConstraint("user_id", "provider", name="uq_calendar_connection_user_provider"),
    )
    op.create_index("ix_calendar_connections_user_id", "calendar_connections", ["user_id"])

    op.create_table(
        "audit_events",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column("entity_type", sa.String(64), nullable=False),
        sa.Column("entity_id", sa.String(64), nullable=True),
        sa.Column("actor", sa.String(32), nullable=False, server_default="user"),
        sa.Column("metadata_json", JSONType(), nullable=False),
        sa.Column("created_at", UTCDateTime(), nullable=False),
    )
    op.create_index("ix_audit_events_user_id", "audit_events", ["user_id"])
    op.create_index("ix_audit_events_event_type", "audit_events", ["event_type"])
    op.create_index("ix_audit_events_user_created", "audit_events", ["user_id", "created_at"])

    op.create_table(
        "revoked_tokens",
        sa.Column("jti", sa.String(64), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_type", sa.String(16), nullable=False),
        sa.Column("expires_at", UTCDateTime(), nullable=False),
        sa.Column("revoked_at", UTCDateTime(), nullable=False),
    )
    op.create_index("ix_revoked_tokens_user_id", "revoked_tokens", ["user_id"])

    op.create_table(
        "assistant_conversations",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(200), nullable=False, server_default="New Conversation"),
        sa.Column("created_at", UTCDateTime(), nullable=False),
        sa.Column("updated_at", UTCDateTime(), nullable=False),
    )
    op.create_index("ix_assistant_conversations_user_id", "assistant_conversations", ["user_id"])
    op.create_index("ix_assistant_conv_user_updated", "assistant_conversations", ["user_id", "updated_at"])

    op.create_table(
        "assistant_messages",
        sa.Column("id", GUID(), primary_key=True),
        sa.Column("conversation_id", GUID(), sa.ForeignKey("assistant_conversations.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", GUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("tool_calls_json", JSONType(), nullable=True),
        sa.Column("proposal_id", GUID(), nullable=True),
        sa.Column("created_at", UTCDateTime(), nullable=False),
    )
    op.create_index("ix_assistant_messages_conversation_id", "assistant_messages", ["conversation_id"])
    op.create_index("ix_assistant_messages_user_id", "assistant_messages", ["user_id"])


def downgrade() -> None:
    op.drop_table("assistant_messages")
    op.drop_table("assistant_conversations")
    op.drop_table("revoked_tokens")
    op.drop_table("audit_events")
    op.drop_table("calendar_connections")
    op.drop_table("evidence_files")
    op.drop_table("check_ins")
    op.drop_table("notification_jobs")
    op.drop_table("reminder_rules")
    op.drop_table("schedule_proposals")
    op.drop_table("schedule_items")
    op.drop_table("availability_blocks")
    op.drop_table("task_occurrences")
    op.drop_table("recurrence_rules")
    op.drop_table("tasks")
    op.drop_table("user_preferences")
    op.drop_table("users")
