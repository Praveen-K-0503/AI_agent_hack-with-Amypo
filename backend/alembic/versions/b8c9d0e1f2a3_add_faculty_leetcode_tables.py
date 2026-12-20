"""Add faculty LeetCode intelligence tables (snapshots, targets, recommendations).

Revision ID: b8c9d0e1f2a3
Revises: a7b8c9d0e1f2
Create Date: 2026-12-20
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "b8c9d0e1f2a3"
down_revision = "a7b8c9d0e1f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)

    if not inspector.has_table("leetcode_snapshots"):
        op.create_table(
            "leetcode_snapshots",
            sa.Column("id", sa.String(), primary_key=True),
            sa.Column("student_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
            sa.Column("leetcode_username", sa.String(length=64), nullable=False),
            sa.Column("source_type", sa.String(length=24), nullable=False, server_default="live_sync"),
            sa.Column("total_solved", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("easy_solved", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("medium_solved", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("hard_solved", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("acceptance_rate", sa.Float(), nullable=True),
            sa.Column("ranking", sa.Integer(), nullable=True),
            sa.Column("contest_rating", sa.Float(), nullable=True),
            sa.Column("contest_global_ranking", sa.Integer(), nullable=True),
            sa.Column("attended_contests", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("top_percentage", sa.Float(), nullable=True),
            sa.Column("current_streak", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("longest_streak", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("active_days", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("topic_counts_json", sa.JSON(), nullable=False, server_default="{}"),
            sa.Column("calendar_json", sa.JSON(), nullable=False, server_default="{}"),
            sa.Column("contest_history_json", sa.JSON(), nullable=False, server_default="[]"),
            sa.Column("recent_submissions_json", sa.JSON(), nullable=False, server_default="[]"),
            sa.Column("badges_json", sa.JSON(), nullable=False, server_default="[]"),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("synced_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint(
                "source_type IN ('live_sync', 'manual_submission', 'cached')",
                name="ck_lc_snapshot_source",
            ),
        )
        op.create_index("ix_leetcode_snapshots_student_id", "leetcode_snapshots", ["student_id"])
        op.create_index("ix_leetcode_snapshots_leetcode_username", "leetcode_snapshots", ["leetcode_username"])
        op.create_index("ix_leetcode_snapshots_synced_at", "leetcode_snapshots", ["synced_at"])
        op.create_index("ix_lc_snap_student_synced", "leetcode_snapshots", ["student_id", "synced_at"])

    if not inspector.has_table("leetcode_topic_targets"):
        op.create_table(
            "leetcode_topic_targets",
            sa.Column("id", sa.String(), primary_key=True),
            sa.Column("student_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
            sa.Column("faculty_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
            sa.Column("topic_name", sa.String(length=80), nullable=False),
            sa.Column("target_count", sa.Integer(), nullable=False, server_default="10"),
            sa.Column("baseline_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("difficulty_focus", sa.String(length=20), nullable=False, server_default="medium"),
            sa.Column("comment", sa.Text(), nullable=True),
            sa.Column("linked_goal_id", sa.String(), sa.ForeignKey("student_goals.id", ondelete="SET NULL"), nullable=True),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="active"),
            sa.Column("due_date", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint("target_count >= 1 AND target_count <= 500", name="ck_lc_target_count"),
            sa.CheckConstraint("status IN ('active', 'completed', 'dismissed')", name="ck_lc_target_status"),
        )
        op.create_index("ix_leetcode_topic_targets_student_id", "leetcode_topic_targets", ["student_id"])
        op.create_index("ix_leetcode_topic_targets_faculty_id", "leetcode_topic_targets", ["faculty_id"])
        op.create_index("ix_leetcode_topic_targets_topic_name", "leetcode_topic_targets", ["topic_name"])

    if not inspector.has_table("leetcode_recommendations"):
        op.create_table(
            "leetcode_recommendations",
            sa.Column("id", sa.String(), primary_key=True),
            sa.Column("student_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
            sa.Column("faculty_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
            sa.Column("topic_name", sa.String(length=80), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("current_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("suggested_target", sa.Integer(), nullable=False, server_default="10"),
            sa.Column("suggested_difficulty", sa.String(length=20), nullable=False, server_default="medium"),
            sa.Column("priority", sa.String(length=12), nullable=False, server_default="medium"),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
            sa.Column("faculty_note", sa.Text(), nullable=True),
            sa.Column("linked_goal_id", sa.String(), sa.ForeignKey("student_goals.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
            sa.CheckConstraint("priority IN ('high', 'medium', 'low')", name="ck_lc_rec_priority"),
            sa.CheckConstraint(
                "status IN ('pending', 'accepted', 'rejected', 'completed')",
                name="ck_lc_rec_status",
            ),
        )
        op.create_index("ix_leetcode_recommendations_student_id", "leetcode_recommendations", ["student_id"])
        op.create_index("ix_leetcode_recommendations_faculty_id", "leetcode_recommendations", ["faculty_id"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)

    if inspector.has_table("leetcode_recommendations"):
        op.drop_index("ix_leetcode_recommendations_faculty_id", table_name="leetcode_recommendations")
        op.drop_index("ix_leetcode_recommendations_student_id", table_name="leetcode_recommendations")
        op.drop_table("leetcode_recommendations")

    if inspector.has_table("leetcode_topic_targets"):
        op.drop_index("ix_leetcode_topic_targets_topic_name", table_name="leetcode_topic_targets")
        op.drop_index("ix_leetcode_topic_targets_faculty_id", table_name="leetcode_topic_targets")
        op.drop_index("ix_leetcode_topic_targets_student_id", table_name="leetcode_topic_targets")
        op.drop_table("leetcode_topic_targets")

    if inspector.has_table("leetcode_snapshots"):
        op.drop_index("ix_lc_snap_student_synced", table_name="leetcode_snapshots")
        op.drop_index("ix_leetcode_snapshots_synced_at", table_name="leetcode_snapshots")
        op.drop_index("ix_leetcode_snapshots_leetcode_username", table_name="leetcode_snapshots")
        op.drop_index("ix_leetcode_snapshots_student_id", table_name="leetcode_snapshots")
        op.drop_table("leetcode_snapshots")
