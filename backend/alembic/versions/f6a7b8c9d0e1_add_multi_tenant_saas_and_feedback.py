"""Add multi-tenant SaaS tables (tenants, qa_feedback) and tenant_id scoping columns.

Revision ID: f6a7b8c9d0e1
Revises: e5f6a7b8c9d0
Create Date: 2026-12-20
"""
from datetime import datetime
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "f6a7b8c9d0e1"
down_revision = "e5f6a7b8c9d0"
branch_labels = None
depends_on = None

DEFAULT_TENANT_ID = "amypo-default"
_SCOPED_TABLES = (
    "operators",
    "agents",
    "action_logs",
    "incidents",
    "qa_students",
    "qa_knowledge_chunks",
)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)

    if not inspector.has_table("tenants"):
        op.create_table(
            "tenants",
            sa.Column("id", sa.String(length=64), primary_key=True),
            sa.Column("slug", sa.String(length=64), unique=True, nullable=False),
            sa.Column("name", sa.String(length=160), nullable=False),
            sa.Column("domain", sa.String(length=120), nullable=True),
            sa.Column("plan", sa.String(length=30), nullable=False, server_default="enterprise"),
            sa.Column("max_students", sa.Integer(), nullable=False, server_default="1000"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("settings_json", sa.JSON(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_tenants_slug", "tenants", ["slug"])
        op.create_index("ix_tenants_domain", "tenants", ["domain"])

    # Seed default college tenant idempotently
    existing = bind.execute(
        sa.text("SELECT id FROM tenants WHERE id = :tid"),
        {"tid": DEFAULT_TENANT_ID},
    ).fetchone()
    if not existing:
        bind.execute(
            sa.text(
                "INSERT INTO tenants (id, slug, name, domain, plan, max_students, is_active, created_at) "
                "VALUES (:id, :slug, :name, :domain, :plan, :max_students, :is_active, :created_at)"
            ),
            {
                "id": DEFAULT_TENANT_ID,
                "slug": DEFAULT_TENANT_ID,
                "name": "AMYPO Institute of Technology",
                "domain": "amypo.edu",
                "plan": "enterprise",
                "max_students": 5000,
                "is_active": True,
                "created_at": datetime.utcnow(),
            },
        )

    if not inspector.has_table("qa_feedback"):
        op.create_table(
            "qa_feedback",
            sa.Column("id", sa.String(), primary_key=True),
            sa.Column("tenant_id", sa.String(length=64), sa.ForeignKey("tenants.id", ondelete="SET NULL"), nullable=True),
            sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="SET NULL"), nullable=True),
            sa.Column("question", sa.String(), nullable=False),
            sa.Column("answer_snippet", sa.String(), nullable=False),
            sa.Column("intent", sa.String(length=60), nullable=True),
            sa.Column("confidence", sa.String(length=16), nullable=True),
            sa.Column("rating", sa.String(length=8), nullable=False),
            sa.Column("comment", sa.String(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint("rating IN ('up', 'down')", name="ck_qa_feedback_rating"),
        )
        op.create_index("ix_qa_feedback_tenant_id", "qa_feedback", ["tenant_id"])
        op.create_index("ix_qa_feedback_operator_id", "qa_feedback", ["operator_id"])
        op.create_index("ix_qa_feedback_rating", "qa_feedback", ["rating"])
        op.create_index("ix_qa_feedback_intent", "qa_feedback", ["intent"])
        op.create_index("ix_qa_feedback_created_at", "qa_feedback", ["created_at"])

    for table in _SCOPED_TABLES:
        if not inspector.has_table(table):
            continue
        cols = {c["name"] for c in inspector.get_columns(table)}
        if "tenant_id" not in cols:
            op.add_column(
                table,
                sa.Column("tenant_id", sa.String(length=64), nullable=True, server_default=DEFAULT_TENANT_ID),
            )
            idx_name = f"ix_{table}_tenant_id"
            existing_idxs = {i["name"] for i in inspector.get_indexes(table)}
            if idx_name not in existing_idxs:
                op.create_index(idx_name, table, ["tenant_id"])
        bind.execute(
            sa.text(f"UPDATE {table} SET tenant_id = :tid WHERE tenant_id IS NULL"),
            {"tid": DEFAULT_TENANT_ID},
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)

    for table in _SCOPED_TABLES:
        if not inspector.has_table(table):
            continue
        cols = {c["name"] for c in inspector.get_columns(table)}
        if "tenant_id" in cols:
            idx_name = f"ix_{table}_tenant_id"
            existing_idxs = {i["name"] for i in inspector.get_indexes(table)}
            if idx_name in existing_idxs:
                op.drop_index(idx_name, table_name=table)
            op.drop_column(table, "tenant_id")

    if inspector.has_table("qa_feedback"):
        op.drop_table("qa_feedback")
    if inspector.has_table("tenants"):
        op.drop_table("tenants")
