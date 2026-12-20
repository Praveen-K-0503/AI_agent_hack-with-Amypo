"""Add persistent server-side chat_sessions and chat_messages tables.

Revision ID: a7b8c9d0e1f2
Revises: f6a7b8c9d0e1
Create Date: 2026-12-20
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "a7b8c9d0e1f2"
down_revision = "f6a7b8c9d0e1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)

    if not inspector.has_table("chat_sessions"):
        op.create_table(
            "chat_sessions",
            sa.Column("id", sa.String(), primary_key=True),
            sa.Column("tenant_id", sa.String(length=64), nullable=False, server_default="amypo-default"),
            sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
            sa.Column("title", sa.String(length=160), nullable=False, server_default="New chat"),
            sa.Column("summary", sa.String(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_chat_sessions_tenant_id", "chat_sessions", ["tenant_id"])
        op.create_index("ix_chat_sessions_operator_id", "chat_sessions", ["operator_id"])
        op.create_index("ix_chat_sessions_updated_at", "chat_sessions", ["updated_at"])

    if not inspector.has_table("chat_messages"):
        op.create_table(
            "chat_messages",
            sa.Column("id", sa.String(), primary_key=True),
            sa.Column("session_id", sa.String(), sa.ForeignKey("chat_sessions.id", ondelete="CASCADE"), nullable=False),
            sa.Column("role", sa.String(length=16), nullable=False),
            sa.Column("content", sa.String(), nullable=False),
            sa.Column("intent", sa.String(length=60), nullable=True),
            sa.Column("confidence", sa.String(length=16), nullable=True),
            sa.Column("blocked", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("sources_json", sa.JSON(), nullable=True),
            sa.Column("agent_trace_json", sa.JSON(), nullable=True),
            sa.Column("latency_ms", sa.Integer(), nullable=True),
            sa.Column("ttft_ms", sa.Integer(), nullable=True),
            sa.Column("faithfulness_score", sa.String(length=16), nullable=True),
            sa.Column("feedback", sa.String(length=8), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint("role IN ('user', 'assistant')", name="ck_chat_messages_role"),
        )
        op.create_index("ix_chat_messages_session_id", "chat_messages", ["session_id"])
        op.create_index("ix_chat_messages_created_at", "chat_messages", ["created_at"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)

    if inspector.has_table("chat_messages"):
        op.drop_index("ix_chat_messages_created_at", table_name="chat_messages")
        op.drop_index("ix_chat_messages_session_id", table_name="chat_messages")
        op.drop_table("chat_messages")

    if inspector.has_table("chat_sessions"):
        op.drop_index("ix_chat_sessions_updated_at", table_name="chat_sessions")
        op.drop_index("ix_chat_sessions_operator_id", table_name="chat_sessions")
        op.drop_index("ix_chat_sessions_tenant_id", table_name="chat_sessions")
        op.drop_table("chat_sessions")
