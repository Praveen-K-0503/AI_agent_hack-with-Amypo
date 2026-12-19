"""Add student_mcq_history table and student_profiles.leetcode_username column.

Revision ID: e5f6a7b8c9d0
Revises: d4e5f6a7b8c9
Create Date: 2026-12-20
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "e5f6a7b8c9d0"
down_revision = "d4e5f6a7b8c9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)

    # 1. Add leetcode_username to student_profiles if not already present
    sp_cols = {c["name"] for c in inspector.get_columns("student_profiles")}
    if "leetcode_username" not in sp_cols:
        op.add_column(
            "student_profiles",
            sa.Column("leetcode_username", sa.String(length=64), nullable=True),
        )
        existing_indexes = {idx["name"] for idx in inspector.get_indexes("student_profiles")}
        if "ix_student_profiles_leetcode_username" not in existing_indexes:
            op.create_index(
                "ix_student_profiles_leetcode_username",
                "student_profiles",
                ["leetcode_username"],
            )

    # 2. Create student_mcq_history table if not already present
    if not inspector.has_table("student_mcq_history"):
        op.create_table(
            "student_mcq_history",
            sa.Column("id", sa.String(), primary_key=True),
            sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
            sa.Column("question_key", sa.String(length=40), nullable=False),
            sa.Column("skill", sa.String(length=40), nullable=False),
            sa.Column("difficulty", sa.String(length=20), nullable=False, server_default="medium"),
            sa.Column("question_text", sa.Text(), nullable=False),
            sa.Column("options_json", sa.JSON(), nullable=False),
            sa.Column("correct_index", sa.Integer(), nullable=False),
            sa.Column("selected_index", sa.Integer(), nullable=True),
            sa.Column("is_correct", sa.Boolean(), nullable=True),
            sa.Column("explanation", sa.Text(), nullable=True),
            sa.Column("source", sa.String(length=30), nullable=False, server_default="curated_bank"),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("answered_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("operator_id", "question_key", name="uq_student_mcq_question"),
        )
        op.create_index("ix_student_mcq_history_operator_id", "student_mcq_history", ["operator_id"])
        op.create_index("ix_student_mcq_history_question_key", "student_mcq_history", ["question_key"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)

    if inspector.has_table("student_mcq_history"):
        op.drop_index("ix_student_mcq_history_question_key", table_name="student_mcq_history")
        op.drop_index("ix_student_mcq_history_operator_id", table_name="student_mcq_history")
        op.drop_table("student_mcq_history")

    sp_cols = {c["name"] for c in inspector.get_columns("student_profiles")}
    if "leetcode_username" in sp_cols:
        existing_indexes = {idx["name"] for idx in inspector.get_indexes("student_profiles")}
        if "ix_student_profiles_leetcode_username" in existing_indexes:
            op.drop_index("ix_student_profiles_leetcode_username", table_name="student_profiles")
        op.drop_column("student_profiles", "leetcode_username")
