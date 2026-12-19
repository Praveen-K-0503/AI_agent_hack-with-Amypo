"""Add Student Intelligence Portal tables.

Revision ID: c3d4e5f6a7b8
Revises: a1b2c3d4e5f6
Create Date: 2026-12-19
"""
from alembic import op
import sqlalchemy as sa

revision = "c3d4e5f6a7b8"
down_revision = "a1b2c3d4e5f6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "student_profiles",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("qa_student_id", sa.String(length=50), nullable=True),
        sa.Column("roll_number", sa.String(length=50), nullable=True),
        sa.Column("year", sa.Integer(), nullable=True),
        sa.Column("semester", sa.Integer(), nullable=True),
        sa.Column("academic_period", sa.String(length=64), nullable=True),
        sa.Column("current_cgpa", sa.Float(), nullable=True),
        sa.Column("career_goal", sa.String(length=120), nullable=True),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("year IS NULL OR (year >= 1 AND year <= 6)", name="ck_student_profiles_year"),
        sa.CheckConstraint("semester IS NULL OR (semester >= 1 AND semester <= 12)", name="ck_student_profiles_semester"),
        sa.CheckConstraint("current_cgpa IS NULL OR (current_cgpa >= 0.0 AND current_cgpa <= 10.0)", name="ck_student_profiles_cgpa"),
    )
    op.create_index("ix_student_profiles_operator_id", "student_profiles", ["operator_id"])
    op.create_index("ix_student_profiles_qa_student_id", "student_profiles", ["qa_student_id"])

    op.create_table(
        "student_academic_records",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("semester", sa.Integer(), nullable=False),
        sa.Column("subject_code", sa.String(length=40), nullable=False),
        sa.Column("subject_name", sa.String(length=150), nullable=False),
        sa.Column("credits", sa.Float(), nullable=False, server_default="3.0"),
        sa.Column("internal_marks", sa.Float(), nullable=True),
        sa.Column("external_marks", sa.Float(), nullable=True),
        sa.Column("grade_point", sa.Float(), nullable=True),
        sa.Column("entry_source", sa.String(length=30), nullable=False, server_default="student_entered"),
        sa.Column("recorded_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("semester >= 1 AND semester <= 12", name="ck_academic_records_semester"),
        sa.CheckConstraint("credits > 0 AND credits <= 20", name="ck_academic_records_credits"),
        sa.CheckConstraint("grade_point IS NULL OR (grade_point >= 0.0 AND grade_point <= 10.0)", name="ck_academic_records_gp"),
        sa.UniqueConstraint("operator_id", "semester", "subject_code", name="uq_student_semester_subject"),
    )
    op.create_index("ix_student_academic_records_operator_id", "student_academic_records", ["operator_id"])
    op.create_index("ix_student_academic_records_semester", "student_academic_records", ["semester"])

    op.create_table(
        "student_attendance_records",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("semester", sa.Integer(), nullable=False),
        sa.Column("subject_name", sa.String(length=150), nullable=False),
        sa.Column("classes_held", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("classes_attended", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("entry_source", sa.String(length=30), nullable=False, server_default="student_entered"),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("classes_held >= 0", name="ck_attendance_held"),
        sa.CheckConstraint("classes_attended >= 0 AND classes_attended <= classes_held", name="ck_attendance_attended"),
        sa.UniqueConstraint("operator_id", "semester", "subject_name", name="uq_student_attendance_subject"),
    )
    op.create_index("ix_student_attendance_records_operator_id", "student_attendance_records", ["operator_id"])
    op.create_index("ix_student_attendance_records_semester", "student_attendance_records", ["semester"])

    op.create_table(
        "student_skills",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("skill_name", sa.String(length=80), nullable=False),
        sa.Column("proficiency", sa.String(length=20), nullable=False, server_default="intermediate"),
        sa.Column("source", sa.String(length=20), nullable=False, server_default="self"),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("proficiency IN ('beginner', 'intermediate', 'advanced')", name="ck_student_skills_proficiency"),
        sa.CheckConstraint("source IN ('self', 'resume', 'verified')", name="ck_student_skills_source"),
        sa.UniqueConstraint("operator_id", "skill_name", name="uq_student_skill_name"),
    )
    op.create_index("ix_student_skills_operator_id", "student_skills", ["operator_id"])

    op.create_table(
        "student_resumes",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("storage_filename", sa.String(length=255), nullable=False, unique=True),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column("text_extracted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("extracted_text", sa.Text(), nullable=True),
        sa.Column("extracted_skills", sa.JSON(), nullable=False),
        sa.Column("extracted_education", sa.JSON(), nullable=False),
        sa.Column("missing_sections", sa.JSON(), nullable=False),
        sa.Column("last_analysis", sa.JSON(), nullable=True),
        sa.Column("uploaded_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_student_resumes_operator_id", "student_resumes", ["operator_id"])

    op.create_table(
        "student_learning_roadmaps",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("career_goal", sa.String(length=120), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_student_learning_roadmaps_operator_id", "student_learning_roadmaps", ["operator_id"])

    op.create_table(
        "student_learning_progress",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("roadmap_id", sa.String(), sa.ForeignKey("student_learning_roadmaps.id", ondelete="CASCADE"), nullable=False),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("domain", sa.String(length=80), nullable=False),
        sa.Column("topic", sa.String(length=180), nullable=False),
        sa.Column("target_week", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("is_skill_gap", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("status IN ('pending', 'in_progress', 'completed')", name="ck_learning_progress_status"),
    )
    op.create_index("ix_student_learning_progress_roadmap_id", "student_learning_progress", ["roadmap_id"])
    op.create_index("ix_student_learning_progress_operator_id", "student_learning_progress", ["operator_id"])

    op.create_table(
        "student_mock_interview_attempts",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("category", sa.String(length=30), nullable=False),
        sa.Column("question_id", sa.String(length=64), nullable=False),
        sa.Column("question_text", sa.Text(), nullable=False),
        sa.Column("answer_text", sa.Text(), nullable=False),
        sa.Column("rubric_score", sa.Float(), nullable=False),
        sa.Column("max_score", sa.Float(), nullable=False, server_default="100.0"),
        sa.Column("feedback_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("category IN ('technical', 'hr', 'dsa', 'dbms', 'os', 'cn', 'oops')", name="ck_mock_interview_category"),
    )
    op.create_index("ix_student_mock_interview_attempts_operator_id", "student_mock_interview_attempts", ["operator_id"])
    op.create_index("ix_student_mock_interview_attempts_category", "student_mock_interview_attempts", ["category"])
    op.create_index("ix_student_mock_interview_attempts_created_at", "student_mock_interview_attempts", ["created_at"])

    op.create_table(
        "student_notifications",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("operator_id", sa.String(), sa.ForeignKey("operators.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=30), nullable=False, server_default="academic"),
        sa.Column("due_date", sa.DateTime(), nullable=True),
        sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.CheckConstraint("category IN ('academic', 'placement', 'deadline', 'interview', 'system')", name="ck_student_notification_category"),
    )
    op.create_index("ix_student_notifications_operator_id", "student_notifications", ["operator_id"])
    op.create_index("ix_student_notifications_created_at", "student_notifications", ["created_at"])


def downgrade() -> None:
    op.drop_table("student_notifications")
    op.drop_table("student_mock_interview_attempts")
    op.drop_table("student_learning_progress")
    op.drop_table("student_learning_roadmaps")
    op.drop_table("student_resumes")
    op.drop_table("student_skills")
    op.drop_table("student_attendance_records")
    op.drop_table("student_academic_records")
    op.drop_table("student_profiles")
