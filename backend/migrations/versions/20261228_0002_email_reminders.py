"""Add email reminder preference columns to user_preferences.

Revision ID: 20261228_0002
Revises: 20261227_0001
Create Date: 2026-12-28 15:25:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261228_0002"
down_revision: Union[str, None] = "20261227_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("user_preferences") as batch_op:
        batch_op.add_column(
            sa.Column(
                "email_reminders_enabled",
                sa.Boolean(),
                nullable=False,
                server_default=sa.true(),
            )
        )
        batch_op.add_column(
            sa.Column(
                "default_reminder_channel",
                sa.String(24),
                nullable=False,
                server_default="both",
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("user_preferences") as batch_op:
        batch_op.drop_column("default_reminder_channel")
        batch_op.drop_column("email_reminders_enabled")
