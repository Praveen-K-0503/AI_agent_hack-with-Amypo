"""Student Intelligence Portal SQLAlchemy models.

All records are strictly scoped to an authenticated Operator via ``operator_id``
(FK -> operators.id, ON DELETE CASCADE). Existing PS3/PS7 tables are untouched.
"""
import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class StudentProfile(Base):
    __tablename__ = "student_profiles"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    operator_id = Column(
        String,
        ForeignKey("operators.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    qa_student_id = Column(String(50), nullable=True, index=True)
    roll_number = Column(String(50), nullable=True)
    year = Column(Integer, nullable=True)
    semester = Column(Integer, nullable=True)
    academic_period = Column(String(64), nullable=True)
    current_cgpa = Column(Float, nullable=True)
    career_goal = Column(String(120), nullable=True)
    leetcode_username = Column(String(64), nullable=True, index=True)
    bio = Column(Text, nullable=True)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    __table_args__ = (
        CheckConstraint("year IS NULL OR (year >= 1 AND year <= 6)", name="ck_student_profiles_year"),
        CheckConstraint("semester IS NULL OR (semester >= 1 AND semester <= 12)", name="ck_student_profiles_semester"),
        CheckConstraint("current_cgpa IS NULL OR (current_cgpa >= 0.0 AND current_cgpa <= 10.0)", name="ck_student_profiles_cgpa"),
    )


class AcademicRecord(Base):
    __tablename__ = "student_academic_records"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    operator_id = Column(
        String,
        ForeignKey("operators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    semester = Column(Integer, nullable=False, index=True)
    subject_code = Column(String(40), nullable=False)
    subject_name = Column(String(150), nullable=False)
    credits = Column(Float, nullable=False, default=3.0)
    internal_marks = Column(Float, nullable=True)
    external_marks = Column(Float, nullable=True)
    grade_point = Column(Float, nullable=True)
    entry_source = Column(String(30), nullable=False, default="student_entered")
    recorded_at = Column(DateTime, default=_utcnow)

    __table_args__ = (
        CheckConstraint("semester >= 1 AND semester <= 12", name="ck_academic_records_semester"),
        CheckConstraint("credits > 0 AND credits <= 20", name="ck_academic_records_credits"),
        CheckConstraint("grade_point IS NULL OR (grade_point >= 0.0 AND grade_point <= 10.0)", name="ck_academic_records_gp"),
        UniqueConstraint("operator_id", "semester", "subject_code", name="uq_student_semester_subject"),
    )


class AttendanceRecord(Base):
    __tablename__ = "student_attendance_records"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    operator_id = Column(
        String,
        ForeignKey("operators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    semester = Column(Integer, nullable=False, index=True)
    subject_name = Column(String(150), nullable=False)
    classes_held = Column(Integer, nullable=False, default=0)
    classes_attended = Column(Integer, nullable=False, default=0)
    entry_source = Column(String(30), nullable=False, default="student_entered")
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    __table_args__ = (
        CheckConstraint("classes_held >= 0", name="ck_attendance_held"),
        CheckConstraint("classes_attended >= 0 AND classes_attended <= classes_held", name="ck_attendance_attended"),
        UniqueConstraint("operator_id", "semester", "subject_name", name="uq_student_attendance_subject"),
    )


class StudentSkill(Base):
    __tablename__ = "student_skills"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    operator_id = Column(
        String,
        ForeignKey("operators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    skill_name = Column(String(80), nullable=False)
    proficiency = Column(String(20), nullable=False, default="intermediate")
    source = Column(String(20), nullable=False, default="self")
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    __table_args__ = (
        CheckConstraint(
            "proficiency IN ('beginner', 'intermediate', 'advanced')",
            name="ck_student_skills_proficiency",
        ),
        CheckConstraint(
            "source IN ('self', 'resume', 'verified')",
            name="ck_student_skills_source",
        ),
        UniqueConstraint("operator_id", "skill_name", name="uq_student_skill_name"),
    )


class StudentResume(Base):
    __tablename__ = "student_resumes"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    operator_id = Column(
        String,
        ForeignKey("operators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    original_filename = Column(String(255), nullable=False)
    storage_filename = Column(String(255), nullable=False, unique=True)
    size_bytes = Column(Integer, nullable=False)
    sha256 = Column(String(64), nullable=False)
    text_extracted = Column(Boolean, nullable=False, default=False)
    extracted_text = Column(Text, nullable=True)
    extracted_skills = Column(JSON, nullable=False, default=list)
    extracted_education = Column(JSON, nullable=False, default=list)
    missing_sections = Column(JSON, nullable=False, default=list)
    last_analysis = Column(JSON, nullable=True)
    is_placement_ready = Column(Boolean, nullable=False, default=False)
    placement_target = Column(String(160), nullable=True)
    shared_with_faculty_at = Column(DateTime, nullable=True)
    uploaded_at = Column(DateTime, default=_utcnow)


class LearningRoadmap(Base):
    __tablename__ = "student_learning_roadmaps"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    operator_id = Column(
        String,
        ForeignKey("operators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    career_goal = Column(String(120), nullable=False)
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)


class LearningProgress(Base):
    __tablename__ = "student_learning_progress"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    roadmap_id = Column(
        String,
        ForeignKey("student_learning_roadmaps.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    operator_id = Column(
        String,
        ForeignKey("operators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    domain = Column(String(80), nullable=False)
    topic = Column(String(180), nullable=False)
    target_week = Column(Integer, nullable=False, default=1)
    is_skill_gap = Column(Boolean, nullable=False, default=False)
    status = Column(String(20), nullable=False, default="pending")
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'in_progress', 'completed')",
            name="ck_learning_progress_status",
        ),
    )


class MockInterviewAttempt(Base):
    __tablename__ = "student_mock_interview_attempts"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    operator_id = Column(
        String,
        ForeignKey("operators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    category = Column(String(30), nullable=False, index=True)
    question_id = Column(String(64), nullable=False)
    question_text = Column(Text, nullable=False)
    answer_text = Column(Text, nullable=False)
    rubric_score = Column(Float, nullable=False)
    max_score = Column(Float, nullable=False, default=100.0)
    feedback_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime, default=_utcnow, index=True)

    __table_args__ = (
        CheckConstraint(
            "category IN ('technical', 'hr', 'dsa', 'dbms', 'os', 'cn', 'oops')",
            name="ck_mock_interview_category",
        ),
    )


class StudentNotification(Base):
    __tablename__ = "student_notifications"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    operator_id = Column(
        String,
        ForeignKey("operators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    category = Column(String(30), nullable=False, default="academic")
    due_date = Column(DateTime, nullable=True)
    is_read = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=_utcnow, index=True)

    __table_args__ = (
        CheckConstraint(
            "category IN ('academic', 'placement', 'deadline', 'interview', 'system')",
            name="ck_student_notification_category",
        ),
    )


class StudentMcqHistory(Base):
    """Per-student non-repeating MCQ history — guarantees no student sees the same MCQ twice."""
    __tablename__ = "student_mcq_history"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    operator_id = Column(
        String,
        ForeignKey("operators.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    question_key = Column(String(40), nullable=False, index=True)
    skill = Column(String(40), nullable=False)
    difficulty = Column(String(20), nullable=False, default="medium")
    question_text = Column(Text, nullable=False)
    options_json = Column(JSON, nullable=False, default=list)
    correct_index = Column(Integer, nullable=False)
    selected_index = Column(Integer, nullable=True)
    is_correct = Column(Boolean, nullable=True)
    explanation = Column(Text, nullable=True)
    source = Column(String(30), nullable=False, default="curated_bank")
    created_at = Column(DateTime, default=_utcnow)
    answered_at = Column(DateTime, nullable=True)

    __table_args__ = (
        UniqueConstraint("operator_id", "question_key", name="uq_student_mcq_question"),
    )
