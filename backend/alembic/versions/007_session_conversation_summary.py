"""session_conversation_summary

Revision ID: 007_session_summary
Revises: 006_redesign
Create Date: 2026-12-26 23:55:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "007_session_summary"
down_revision: Union[str, None] = "006_redesign"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("research_sessions")}

    if "conversation_summary" not in cols:
        op.add_column("research_sessions", sa.Column("conversation_summary", sa.Text(), nullable=True))
    if "summary_message_count" not in cols:
        op.add_column(
            "research_sessions",
            sa.Column("summary_message_count", sa.Integer(), server_default="0", nullable=False),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("research_sessions")}

    if "summary_message_count" in cols:
        op.drop_column("research_sessions", "summary_message_count")
    if "conversation_summary" in cols:
        op.drop_column("research_sessions", "conversation_summary")
