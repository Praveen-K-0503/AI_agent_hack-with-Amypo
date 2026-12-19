"""Add AURA Faculty Portal tables.

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-12-19
"""
from alembic import op
import sqlalchemy as sa

revision = "d4e5f6a7b8c9"
down_revision = "c3d4e5f6a7b8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "faculty_student_assignments",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("faculty_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("student_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("course_name", sa.String(length=120), nullable=True),
        sa.Column("semester", sa.Integer(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("assigned_at", sa.DateTime(), nullable=True),
        sa.Column("ended_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("semester IS NULL OR (semester >= 1 AND semester <= 12)", name="ck_fsa_semester"),
    )
    op.create_index("ix_fsa_faculty_student_active", "faculty_student_assignments", ["faculty_id", "student_id", "is_active"])

    op.create_table(
        "resume_reviews",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("resume_id", sa.String(), sa.ForeignKey("student_resumes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("faculty_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="pending_review"),
        sa.Column("comments", sa.Text(), nullable=False, server_default=""),
        sa.Column("suggestions", sa.Text(), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint(
            "status IN ('pending_review', 'under_review', 'feedback_provided', 'revision_requested', 'approved')",
            name="ck_resume_review_status",
        ),
    )

    op.create_table(
        "interview_evaluations",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("attempt_id", sa.String(), sa.ForeignKey("student_mock_interview_attempts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("faculty_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("technical_score", sa.Float(), nullable=False),
        sa.Column("problem_solving_score", sa.Float(), nullable=False),
        sa.Column("communication_score", sa.Float(), nullable=False),
        sa.Column("logical_thinking_score", sa.Float(), nullable=False),
        sa.Column("confidence_score", sa.Float(), nullable=False),
        sa.Column("feedback", sa.Text(), nullable=False, server_default=""),
        sa.Column("recommended_topics", sa.Text(), nullable=True),
        sa.Column("evaluated_at", sa.DateTime(), nullable=True),
    )

    op.create_table(
        "learning_guidance_notes",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("student_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("faculty_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("roadmap_id", sa.String(), sa.ForeignKey("student_learning_roadmaps.id", ondelete="SET NULL"), nullable=True),
        sa.Column("recommendation", sa.Text(), nullable=False),
        sa.Column("resource_title", sa.String(length=160), nullable=True),
        sa.Column("resource_url", sa.String(length=300), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )

    op.create_table(
        "student_early_warnings",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("student_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("category", sa.String(length=30), nullable=False),
        sa.Column("severity", sa.String(length=15), nullable=False),
        sa.Column("rule_key", sa.String(length=80), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("evidence_json", sa.JSON(), nullable=False),
        sa.Column("recommended_action", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="active"),
        sa.Column("detected_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("category IN ('attendance', 'academic', 'learning', 'placement')", name="ck_sew_category"),
        sa.CheckConstraint("severity IN ('low', 'medium', 'high')", name="ck_sew_severity"),
        sa.CheckConstraint("status IN ('active', 'reviewed', 'resolved', 'dismissed')", name="ck_sew_status"),
    )
    op.create_index("ix_sew_student_rule_status", "student_early_warnings", ["student_id", "rule_key", "status"])

    op.create_table(
        "warning_reviews",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("warning_id", sa.String(), sa.ForeignKey("student_early_warnings.id", ondelete="CASCADE"), nullable=False),
        sa.Column("faculty_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("action", sa.String(length=20), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False, server_default=""),
        sa.Column("follow_up_date", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )

    op.create_table(
        "student_interventions",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("student_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("faculty_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("warning_id", sa.String(), sa.ForeignKey("student_early_warnings.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("follow_up_date", sa.DateTime(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="open"),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )

    op.create_table(
        "mentorship_sessions",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("student_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("faculty_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("scheduled_at", sa.DateTime(), nullable=False),
        sa.Column("agenda", sa.String(length=250), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("private_notes", sa.Text(), nullable=True),
        sa.Column("next_follow_up_at", sa.DateTime(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="scheduled"),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )

    op.create_table(
        "mentorship_actions",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("session_id", sa.String(), sa.ForeignKey("mentorship_sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("student_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("action_item", sa.String(length=250), nullable=False),
        sa.Column("due_date", sa.DateTime(), nullable=True),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("shared_with_student", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )

    op.create_table(
        "student_goals",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("student_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("category", sa.String(length=40), nullable=False, server_default="skill"),
        sa.Column("start_date", sa.DateTime(), nullable=True),
        sa.Column("target_date", sa.DateTime(), nullable=True),
        sa.Column("target_value", sa.String(length=80), nullable=True),
        sa.Column("progress_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=25), nullable=False, server_default="not_started"),
        sa.Column("evidence_text", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )

    op.create_table(
        "student_goal_milestones",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("goal_id", sa.String(), sa.ForeignKey("student_goals.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(length=180), nullable=False),
        sa.Column("is_completed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
    )

    op.create_table(
        "goal_feedback",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("goal_id", sa.String(), sa.ForeignKey("student_goals.id", ondelete="CASCADE"), nullable=False),
        sa.Column("faculty_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False),
        sa.Column("status_after", sa.String(length=25), nullable=True),
        sa.Column("verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("goal_feedback")
    op.drop_table("student_goal_milestones")
    op.drop_table("student_goals")
    op.drop_table("mentorship_actions")
    op.drop_table("mentorship_sessions")
    op.drop_table("student_interventions")
    op.drop_table("warning_reviews")
    op.drop_table("student_early_warnings")
    op.drop_table("learning_guidance_notes")
    op.drop_table("interview_evaluations")
    op.drop_table("resume_reviews")
    op.drop_table("faculty_student_assignments")
