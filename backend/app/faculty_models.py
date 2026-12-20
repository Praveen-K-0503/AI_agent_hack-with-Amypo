"""AURA Faculty Portal SQLAlchemy models.

All faculty-student intelligence, mentorship, early warning, goal monitoring,
resume review, and interview evaluation entities. Strictly scoped to authenticated
operators via foreign keys to ``operators.id`` (ON DELETE CASCADE).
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
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class FacultyStudentAssignment(Base):
    __tablename__ = "faculty_student_assignments"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    faculty_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    course_name = Column(String(120), nullable=True)
    semester = Column(Integer, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    assigned_at = Column(DateTime, default=_utcnow)
    ended_at = Column(DateTime, nullable=True)

    __table_args__ = (
        CheckConstraint("semester IS NULL OR (semester >= 1 AND semester <= 12)", name="ck_fsa_semester"),
        Index("ix_fsa_faculty_student_active", "faculty_id", "student_id", "is_active"),
    )


class ResumeReview(Base):
    __tablename__ = "resume_reviews"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    resume_id = Column(String, ForeignKey("student_resumes.id", ondelete="CASCADE"), nullable=False, index=True)
    faculty_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(30), nullable=False, default="pending_review")
    comments = Column(Text, nullable=False, default="")
    suggestions = Column(Text, nullable=True)
    reviewed_at = Column(DateTime, default=_utcnow)

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending_review', 'under_review', 'feedback_provided', 'revision_requested', 'approved')",
            name="ck_resume_review_status",
        ),
    )


class InterviewEvaluation(Base):
    __tablename__ = "interview_evaluations"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    attempt_id = Column(String, ForeignKey("student_mock_interview_attempts.id", ondelete="CASCADE"), nullable=False, index=True)
    faculty_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    technical_score = Column(Float, nullable=False)
    problem_solving_score = Column(Float, nullable=False)
    communication_score = Column(Float, nullable=False)
    logical_thinking_score = Column(Float, nullable=False)
    confidence_score = Column(Float, nullable=False)
    feedback = Column(Text, nullable=False, default="")
    recommended_topics = Column(Text, nullable=True)
    evaluated_at = Column(DateTime, default=_utcnow)

    __table_args__ = (
        CheckConstraint("technical_score >= 0 AND technical_score <= 10", name="ck_ie_tech"),
        CheckConstraint("problem_solving_score >= 0 AND problem_solving_score <= 10", name="ck_ie_ps"),
        CheckConstraint("communication_score >= 0 AND communication_score <= 10", name="ck_ie_comm"),
        CheckConstraint("logical_thinking_score >= 0 AND logical_thinking_score <= 10", name="ck_ie_logic"),
        CheckConstraint("confidence_score >= 0 AND confidence_score <= 10", name="ck_ie_conf"),
    )


class LearningGuidanceNote(Base):
    __tablename__ = "learning_guidance_notes"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    faculty_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    roadmap_id = Column(String, ForeignKey("student_learning_roadmaps.id", ondelete="SET NULL"), nullable=True)
    recommendation = Column(Text, nullable=False)
    resource_title = Column(String(160), nullable=True)
    resource_url = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=_utcnow, index=True)


class StudentEarlyWarning(Base):
    __tablename__ = "student_early_warnings"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    category = Column(String(30), nullable=False, index=True)
    severity = Column(String(15), nullable=False, index=True)
    rule_key = Column(String(80), nullable=False)
    reason = Column(Text, nullable=False)
    evidence_json = Column(JSON, nullable=False, default=dict)
    recommended_action = Column(Text, nullable=False)
    status = Column(String(20), nullable=False, default="active", index=True)
    detected_at = Column(DateTime, default=_utcnow, index=True)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    __table_args__ = (
        CheckConstraint("category IN ('attendance', 'academic', 'learning', 'placement')", name="ck_sew_category"),
        CheckConstraint("severity IN ('low', 'medium', 'high')", name="ck_sew_severity"),
        CheckConstraint("status IN ('active', 'reviewed', 'resolved', 'dismissed')", name="ck_sew_status"),
        Index("ix_sew_student_rule_status", "student_id", "rule_key", "status"),
    )


class WarningReview(Base):
    __tablename__ = "warning_reviews"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    warning_id = Column(String, ForeignKey("student_early_warnings.id", ondelete="CASCADE"), nullable=False, index=True)
    faculty_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    action = Column(String(20), nullable=False)
    comment = Column(Text, nullable=False, default="")
    follow_up_date = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_utcnow)

    __table_args__ = (
        CheckConstraint("action IN ('reviewed', 'intervened', 'resolved', 'dismissed')", name="ck_wr_action"),
    )


class StudentIntervention(Base):
    __tablename__ = "student_interventions"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    faculty_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    warning_id = Column(String, ForeignKey("student_early_warnings.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(160), nullable=False)
    description = Column(Text, nullable=False, default="")
    follow_up_date = Column(DateTime, nullable=True)
    status = Column(String(20), nullable=False, default="open")
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    __table_args__ = (
        CheckConstraint("status IN ('open', 'in_progress', 'completed')", name="ck_si_status"),
    )


class MentorshipSession(Base):
    __tablename__ = "mentorship_sessions"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    faculty_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    scheduled_at = Column(DateTime, nullable=False, index=True)
    agenda = Column(String(250), nullable=False)
    summary = Column(Text, nullable=True)
    # Confidential: NEVER exposed to student-facing endpoints
    private_notes = Column(Text, nullable=True)
    next_follow_up_at = Column(DateTime, nullable=True)
    status = Column(String(20), nullable=False, default="scheduled")
    created_at = Column(DateTime, default=_utcnow)

    __table_args__ = (
        CheckConstraint("status IN ('scheduled', 'completed', 'cancelled')", name="ck_ms_status"),
    )


class MentorshipAction(Base):
    __tablename__ = "mentorship_actions"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id = Column(String, ForeignKey("mentorship_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    action_item = Column(String(250), nullable=False)
    due_date = Column(DateTime, nullable=True)
    status = Column(String(20), nullable=False, default="pending")
    shared_with_student = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=_utcnow)

    __table_args__ = (
        CheckConstraint("status IN ('pending', 'in_progress', 'completed')", name="ck_ma_status"),
    )


class StudentGoal(Base):
    __tablename__ = "student_goals"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(180), nullable=False)
    description = Column(Text, nullable=True)
    category = Column(String(40), nullable=False, default="skill")
    start_date = Column(DateTime, default=_utcnow)
    target_date = Column(DateTime, nullable=True)
    target_value = Column(String(80), nullable=True)
    progress_pct = Column(Float, nullable=False, default=0.0)
    status = Column(String(25), nullable=False, default="not_started", index=True)
    evidence_text = Column(Text, nullable=True)
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    __table_args__ = (
        CheckConstraint("progress_pct >= 0 AND progress_pct <= 100", name="ck_sg_progress"),
        CheckConstraint(
            "status IN ('not_started', 'in_progress', 'awaiting_review', 'completed', 'delayed', 'needs_revision')",
            name="ck_sg_status",
        ),
    )


class StudentGoalMilestone(Base):
    __tablename__ = "student_goal_milestones"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    goal_id = Column(String, ForeignKey("student_goals.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(180), nullable=False)
    is_completed = Column(Boolean, nullable=False, default=False)
    completed_at = Column(DateTime, nullable=True)


class GoalFeedback(Base):
    __tablename__ = "goal_feedback"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    goal_id = Column(String, ForeignKey("student_goals.id", ondelete="CASCADE"), nullable=False, index=True)
    faculty_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    comment = Column(Text, nullable=False)
    status_after = Column(String(25), nullable=True)
    verified = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, default=_utcnow)


# ── Faculty-Specific LeetCode Coding Intelligence (Additive) ────────────────
class LeetCodeSnapshot(Base):
    """Timestamped student LeetCode coding snapshot for real historical tracking."""
    __tablename__ = "leetcode_snapshots"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    leetcode_username = Column(String(64), nullable=False, index=True)
    source_type = Column(String(24), nullable=False, default="live_sync")
    total_solved = Column(Integer, nullable=False, default=0)
    easy_solved = Column(Integer, nullable=False, default=0)
    medium_solved = Column(Integer, nullable=False, default=0)
    hard_solved = Column(Integer, nullable=False, default=0)
    acceptance_rate = Column(Float, nullable=True)
    ranking = Column(Integer, nullable=True)
    contest_rating = Column(Float, nullable=True)
    contest_global_ranking = Column(Integer, nullable=True)
    attended_contests = Column(Integer, nullable=False, default=0)
    top_percentage = Column(Float, nullable=True)
    current_streak = Column(Integer, nullable=False, default=0)
    longest_streak = Column(Integer, nullable=False, default=0)
    active_days = Column(Integer, nullable=False, default=0)
    topic_counts_json = Column(JSON, nullable=False, default=dict)
    calendar_json = Column(JSON, nullable=False, default=dict)
    contest_history_json = Column(JSON, nullable=False, default=list)
    recent_submissions_json = Column(JSON, nullable=False, default=list)
    badges_json = Column(JSON, nullable=False, default=list)
    notes = Column(Text, nullable=True)
    synced_at = Column(DateTime, default=_utcnow, index=True)

    __table_args__ = (
        CheckConstraint(
            "source_type IN ('live_sync', 'manual_submission', 'cached')",
            name="ck_lc_snapshot_source",
        ),
        Index("ix_lc_snap_student_synced", "student_id", "synced_at"),
    )


class LeetCodeTopicTarget(Base):
    """Faculty-assigned DSA practice target, optionally linked to an existing StudentGoal."""
    __tablename__ = "leetcode_topic_targets"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    faculty_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    topic_name = Column(String(80), nullable=False, index=True)
    target_count = Column(Integer, nullable=False, default=10)
    baseline_count = Column(Integer, nullable=False, default=0)
    difficulty_focus = Column(String(20), nullable=False, default="medium")
    comment = Column(Text, nullable=True)
    linked_goal_id = Column(String, ForeignKey("student_goals.id", ondelete="SET NULL"), nullable=True)
    status = Column(String(20), nullable=False, default="active")
    due_date = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    __table_args__ = (
        CheckConstraint("target_count >= 1 AND target_count <= 500", name="ck_lc_target_count"),
        CheckConstraint("status IN ('active', 'completed', 'dismissed')", name="ck_lc_target_status"),
    )


class LeetCodeRecommendation(Base):
    """Explainable DSA practice recommendations and faculty decisions."""
    __tablename__ = "leetcode_recommendations"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    student_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    faculty_id = Column(String, ForeignKey("operators.id", ondelete="CASCADE"), nullable=False, index=True)
    topic_name = Column(String(80), nullable=False)
    reason = Column(Text, nullable=False)
    current_count = Column(Integer, nullable=False, default=0)
    suggested_target = Column(Integer, nullable=False, default=10)
    suggested_difficulty = Column(String(20), nullable=False, default="medium")
    priority = Column(String(12), nullable=False, default="medium")
    status = Column(String(20), nullable=False, default="pending")
    faculty_note = Column(Text, nullable=True)
    linked_goal_id = Column(String, ForeignKey("student_goals.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, default=_utcnow)
    updated_at = Column(DateTime, default=_utcnow, onupdate=_utcnow)

    __table_args__ = (
        CheckConstraint("priority IN ('high', 'medium', 'low')", name="ck_lc_rec_priority"),
        CheckConstraint("status IN ('pending', 'accepted', 'rejected', 'completed')", name="ck_lc_rec_status"),
    )
