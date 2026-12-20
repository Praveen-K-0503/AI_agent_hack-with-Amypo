"""AURA Faculty Portal API Router.

Strictly restricted to authenticated ``faculty`` operators via JWT + RBAC.
Enforces assigned-student authorization on every student-specific endpoint (IDOR protection),
logs sensitive actions to the SHA-256 hash-chained audit ledger, and screens AI Faculty
Assistant queries through the PS3 threat pre-filter before scoped retrieval.
"""
from __future__ import annotations

import csv
import io
import logging
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit_chain import append_security_event
from app.core.auth import get_current_operator
from app.core.database import get_db
from app.faculty_models import (
    FacultyStudentAssignment,
    GoalFeedback,
    InterviewEvaluation,
    LearningGuidanceNote,
    MentorshipAction,
    MentorshipSession,
    ResumeReview,
    StudentEarlyWarning,
    StudentGoal,
    StudentGoalMilestone,
    StudentIntervention,
    WarningReview,
)
from app.models import Operator
from app.qa.models import Company
from app.qa.orchestrator import _THREAT_PATTERNS
from app.student_models import (
    AcademicRecord,
    AttendanceRecord,
    LearningProgress,
    LearningRoadmap,
    MockInterviewAttempt,
    StudentNotification,
    StudentProfile,
    StudentResume,
    StudentSkill,
)

logger = logging.getLogger("aura.faculty")
router = APIRouter(prefix="/faculty", tags=["Faculty Portal"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def get_current_faculty(operator: Operator = Depends(get_current_operator)) -> Operator:
    if operator.role != "faculty":
        raise HTTPException(
            status_code=403,
            detail="Only authenticated faculty members can access the Faculty Portal.",
        )
    return operator


def _assigned_student_ids(db: Session, faculty_id: str) -> List[str]:
    rows = (
        db.query(FacultyStudentAssignment.student_id)
        .filter(
            FacultyStudentAssignment.faculty_id == faculty_id,
            FacultyStudentAssignment.is_active.is_(True),
        )
        .distinct()
        .all()
    )
    return [r[0] for r in rows]


def _assert_assigned(db: Session, faculty_id: str, student_id: str) -> Operator:
    assignment = (
        db.query(FacultyStudentAssignment)
        .filter(
            FacultyStudentAssignment.faculty_id == faculty_id,
            FacultyStudentAssignment.student_id == student_id,
            FacultyStudentAssignment.is_active.is_(True),
        )
        .first()
    )
    if not assignment:
        raise HTTPException(
            status_code=403,
            detail="You are not assigned to access this student's records.",
        )
    student = db.query(Operator).filter(Operator.id == student_id, Operator.role == "student").first()
    if not student:
        raise HTTPException(status_code=404, detail="Student account not found.")
    return student


def _notify_student(db: Session, student_id: str, title: str, message: str, category: str = "academic") -> None:
    db.add(StudentNotification(
        operator_id=student_id,
        title=title[:160],
        message=message,
        category=category,
        is_read=False,
    ))


def _audit(db: Session, faculty: Operator, event_type: str, description: str, severity: str = "info", metadata: Optional[dict] = None) -> None:
    try:
        append_security_event(
            event_type=event_type,
            severity=severity,
            source="faculty_portal",
            description=description,
            db=db,
            operator_id=faculty.id,
            metadata_json=metadata or {},
        )
    except Exception as exc:
        logger.warning("Faculty audit event skipped (%s): %s", event_type, exc)


def _student_cgpa_and_att(db: Session, student_id: str) -> Dict[str, Any]:
    profile = db.query(StudentProfile).filter(StudentProfile.operator_id == student_id).first()
    academics = db.query(AcademicRecord).filter(AcademicRecord.operator_id == student_id).all()
    attendance = db.query(AttendanceRecord).filter(AttendanceRecord.operator_id == student_id).all()

    total_w = 0.0
    total_c = 0.0
    for r in academics:
        if r.grade_point is not None:
            total_w += float(r.grade_point) * float(r.credits)
            total_c += float(r.credits)
    cgpa = round(total_w / total_c, 2) if total_c > 0 else (round(float(profile.current_cgpa), 2) if (profile and profile.current_cgpa is not None) else None)

    held = sum(a.classes_held for a in attendance)
    attended = sum(a.classes_attended for a in attendance)
    att_pct = round((attended / held) * 100.0, 1) if held > 0 else None
    return {"cgpa": cgpa, "attendance_pct": att_pct, "classes_held": held, "classes_attended": attended, "academics": academics, "attendance": attendance, "profile": profile}


# ── Pydantic Schemas ─────────────────────────────────────────────────────────
class AssignmentCreate(BaseModel):
    student_id: str
    course_name: Optional[str] = Field(default=None, max_length=120)
    semester: Optional[int] = Field(default=None, ge=1, le=12)


class ResumeReviewCreate(BaseModel):
    status: str = Field(..., pattern="^(pending_review|under_review|feedback_provided|revision_requested|approved)$")
    comments: str = Field(..., min_length=2, max_length=4000)
    suggestions: Optional[str] = Field(default=None, max_length=4000)


class InterviewEvalCreate(BaseModel):
    technical_score: float = Field(..., ge=0, le=10)
    problem_solving_score: float = Field(..., ge=0, le=10)
    communication_score: float = Field(..., ge=0, le=10)
    logical_thinking_score: float = Field(..., ge=0, le=10)
    confidence_score: float = Field(..., ge=0, le=10)
    feedback: str = Field(..., min_length=2, max_length=4000)
    recommended_topics: Optional[str] = Field(default=None, max_length=1000)


class GuidanceCreate(BaseModel):
    student_id: str
    roadmap_id: Optional[str] = None
    recommendation: str = Field(..., min_length=3, max_length=2000)
    resource_title: Optional[str] = Field(default=None, max_length=160)
    resource_url: Optional[str] = Field(default=None, max_length=300)


class WarningReviewCreate(BaseModel):
    action: str = Field(..., pattern="^(reviewed|intervened|resolved|dismissed)$")
    comment: str = Field(..., min_length=2, max_length=2000)
    follow_up_date: Optional[datetime] = None


class InterventionCreate(BaseModel):
    student_id: str
    warning_id: Optional[str] = None
    title: str = Field(..., min_length=2, max_length=160)
    description: str = Field(default="", max_length=2000)
    follow_up_date: Optional[datetime] = None


class MentorshipSessionCreate(BaseModel):
    student_id: str
    scheduled_at: datetime
    agenda: str = Field(..., min_length=2, max_length=250)
    summary: Optional[str] = Field(default=None, max_length=2000)
    private_notes: Optional[str] = Field(default=None, max_length=2000)
    next_follow_up_at: Optional[datetime] = None


class MentorshipSessionUpdate(BaseModel):
    status: Optional[str] = Field(default=None, pattern="^(scheduled|completed|cancelled)$")
    summary: Optional[str] = Field(default=None, max_length=2000)
    private_notes: Optional[str] = Field(default=None, max_length=2000)
    next_follow_up_at: Optional[datetime] = None


class MentorshipActionCreate(BaseModel):
    action_item: str = Field(..., min_length=2, max_length=250)
    due_date: Optional[datetime] = None
    shared_with_student: bool = True


class GoalFeedbackCreate(BaseModel):
    comment: str = Field(..., min_length=2, max_length=2000)
    status_after: Optional[str] = Field(
        default=None,
        pattern="^(not_started|in_progress|awaiting_review|completed|delayed|needs_revision)$",
    )
    verified: bool = False


class FacultyAssistantRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1000)
    student_id: Optional[str] = None


# ── Roster & Assignments ─────────────────────────────────────────────────────
@router.get("/roster", summary="List all student accounts with assignment status for this faculty")
def get_roster(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    students = db.query(Operator).filter(Operator.role == "student", Operator.is_active.is_(True)).order_by(Operator.username.asc()).all()
    active_assignments = {
        a.student_id: a
        for a in db.query(FacultyStudentAssignment)
        .filter(FacultyStudentAssignment.faculty_id == faculty.id, FacultyStudentAssignment.is_active.is_(True))
        .all()
    }
    student_ids = [s.id for s in students]
    profiles = {
        p.operator_id: p
        for p in db.query(StudentProfile).filter(StudentProfile.operator_id.in_(student_ids)).all()
    } if student_ids else {}
    from app.faculty_models import LeetCodeSnapshot
    latest_sync_map: Dict[str, Any] = {}
    if student_ids:
        for snap in (
            db.query(LeetCodeSnapshot)
            .filter(LeetCodeSnapshot.student_id.in_(student_ids))
            .order_by(LeetCodeSnapshot.synced_at.desc())
            .all()
        ):
            if snap.student_id not in latest_sync_map:
                latest_sync_map[snap.student_id] = snap
    out = []
    for s in students:
        a = active_assignments.get(s.id)
        p = profiles.get(s.id)
        snap = latest_sync_map.get(s.id)
        lc_user = p.leetcode_username if p else None
        out.append({
            "id": s.id,
            "username": s.username,
            "full_name": s.full_name or s.username,
            "email": s.email,
            "department": s.department,
            "roll_number": p.roll_number if p else None,
            "year": p.year if p else None,
            "semester": a.semester if a else (p.semester if p else None),
            "leetcode_username": lc_user or (snap.leetcode_username if snap else None),
            "leetcode_connected": bool(lc_user or snap),
            "leetcode_last_synced_at": snap.synced_at.isoformat() if snap and snap.synced_at else None,
            "leetcode_total_solved": snap.total_solved if (a and snap) else None,
            "is_assigned": a is not None,
            "assignment_id": a.id if a else None,
            "course_name": a.course_name if a else None,
        })
    return out


@router.post("/assignments", status_code=201, summary="Assign a student to this faculty member")
def create_assignment(
    body: AssignmentCreate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    student = db.query(Operator).filter(Operator.id == body.student_id, Operator.role == "student").first()
    if not student:
        raise HTTPException(status_code=404, detail="Student account not found.")

    existing = (
        db.query(FacultyStudentAssignment)
        .filter(
            FacultyStudentAssignment.faculty_id == faculty.id,
            FacultyStudentAssignment.student_id == student.id,
            FacultyStudentAssignment.is_active.is_(True),
        )
        .first()
    )
    if existing:
        existing.course_name = body.course_name
        existing.semester = body.semester
        db.commit()
        return {"id": existing.id, "student_id": student.id, "is_active": True}

    row = FacultyStudentAssignment(
        faculty_id=faculty.id,
        student_id=student.id,
        course_name=(body.course_name or "").strip() or None,
        semester=body.semester,
        is_active=True,
    )
    db.add(row)
    _notify_student(
        db,
        student.id,
        "Faculty mentor assigned",
        f"{faculty.full_name or faculty.username} has been assigned as your faculty mentor.",
        "system",
    )
    db.commit()
    db.refresh(row)
    _audit(db, faculty, "FACULTY_STUDENT_ASSIGNED", f"Assigned student {student.username} to faculty {faculty.username}", metadata={"student_id": student.id})
    return {"id": row.id, "student_id": student.id, "is_active": True}


@router.delete("/assignments/{assignment_id}", summary="End a faculty-student assignment")
def end_assignment(
    assignment_id: str,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    row = db.query(FacultyStudentAssignment).filter(
        FacultyStudentAssignment.id == assignment_id,
        FacultyStudentAssignment.faculty_id == faculty.id,
        FacultyStudentAssignment.is_active.is_(True),
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Active assignment not found.")
    row.is_active = False
    row.ended_at = _utcnow()
    db.commit()
    _audit(db, faculty, "FACULTY_STUDENT_UNASSIGNED", f"Ended assignment {assignment_id}", metadata={"student_id": row.student_id})
    return {"status": "ended", "id": assignment_id}


# ── Dashboard & Notifications ────────────────────────────────────────────────
@router.get("/dashboard", summary="Faculty Portal overview dashboard using real database records")
def get_faculty_dashboard(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    s_ids = _assigned_student_ids(db, faculty.id)
    assignments = db.query(FacultyStudentAssignment).filter(
        FacultyStudentAssignment.faculty_id == faculty.id,
        FacultyStudentAssignment.is_active.is_(True),
    ).all()
    courses = sorted({a.course_name for a in assignments if a.course_name})

    cgpas: List[float] = []
    atts: List[float] = []
    low_att_count = 0
    low_acad_count = 0
    student_summaries = []

    if s_ids:
        students = db.query(Operator).filter(Operator.id.in_(s_ids)).all()
        for s in students:
            stats = _student_cgpa_and_att(db, s.id)
            if stats["cgpa"] is not None:
                cgpas.append(stats["cgpa"])
                if stats["cgpa"] < 6.0:
                    low_acad_count += 1
            if stats["attendance_pct"] is not None:
                atts.append(stats["attendance_pct"])
                if stats["attendance_pct"] < 75.0:
                    low_att_count += 1
            student_summaries.append({
                "id": s.id,
                "name": s.full_name or s.username,
                "username": s.username,
                "department": s.department,
                "cgpa": stats["cgpa"],
                "attendance_pct": stats["attendance_pct"],
            })

    active_warnings = (
        db.query(StudentEarlyWarning)
        .filter(StudentEarlyWarning.student_id.in_(s_ids), StudentEarlyWarning.status == "active")
        .all()
        if s_ids else []
    )
    warning_counts = {"low": 0, "medium": 0, "high": 0}
    for w in active_warnings:
        warning_counts[w.severity] = warning_counts.get(w.severity, 0) + 1

    resumes = db.query(StudentResume).filter(StudentResume.operator_id.in_(s_ids)).all() if s_ids else []
    reviewed_resume_ids = {r.resume_id for r in db.query(ResumeReview).filter(ResumeReview.faculty_id == faculty.id).all()}
    pending_resumes = sum(1 for r in resumes if r.id not in reviewed_resume_ids)

    attempts = db.query(MockInterviewAttempt).filter(MockInterviewAttempt.operator_id.in_(s_ids)).all() if s_ids else []
    eval_attempt_ids = {e.attempt_id for e in db.query(InterviewEvaluation).filter(InterviewEvaluation.faculty_id == faculty.id).all()}
    pending_interviews = sum(1 for a in attempts if a.id not in eval_attempt_ids)

    goals = db.query(StudentGoal).filter(StudentGoal.student_id.in_(s_ids)).all() if s_ids else []
    goals_completed = sum(1 for g in goals if g.status == "completed")
    goals_awaiting = sum(1 for g in goals if g.status == "awaiting_review")

    upcoming_sessions = (
        db.query(MentorshipSession)
        .filter(
            MentorshipSession.faculty_id == faculty.id,
            MentorshipSession.status == "scheduled",
        )
        .order_by(MentorshipSession.scheduled_at.asc())
        .limit(5)
        .all()
    )
    student_map = {s["id"]: s["name"] for s in student_summaries}

    return {
        "faculty": {
            "id": faculty.id,
            "username": faculty.username,
            "full_name": faculty.full_name or faculty.username,
            "department": faculty.department,
            "email": faculty.email,
        },
        "summary": {
            "assigned_students": len(s_ids),
            "assigned_courses": len(courses),
            "avg_cgpa": round(sum(cgpas) / len(cgpas), 2) if cgpas else None,
            "avg_attendance_pct": round(sum(atts) / len(atts), 1) if atts else None,
            "students_needing_attention": len({*[w.student_id for w in active_warnings]}) if active_warnings else (low_att_count + low_acad_count),
            "active_warnings": len(active_warnings),
            "warning_breakdown": warning_counts,
            "pending_resume_reviews": pending_resumes,
            "pending_interview_evaluations": pending_interviews,
            "goals_total": len(goals),
            "goals_completed": goals_completed,
            "goals_awaiting_review": goals_awaiting,
            "upcoming_meetings": len(upcoming_sessions),
        },
        "courses": courses,
        "students": student_summaries,
        "upcoming_sessions": [
            {
                "id": m.id,
                "student_id": m.student_id,
                "student_name": student_map.get(m.student_id, m.student_id),
                "scheduled_at": m.scheduled_at.isoformat() if m.scheduled_at else None,
                "agenda": m.agenda,
                "status": m.status,
            }
            for m in upcoming_sessions
        ],
    }


@router.get("/notifications", summary="Dynamic faculty notifications from real pending items")
def get_faculty_notifications(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    from app.student_models import StudentNotification

    s_ids = _assigned_student_ids(db, faculty.id)
    notes: List[Dict[str, Any]] = []
    direct_notes = (
        db.query(StudentNotification)
        .filter(StudentNotification.operator_id == faculty.id)
        .order_by(StudentNotification.created_at.desc())
        .limit(10)
        .all()
    )
    for dn in direct_notes:
        notes.append({
            "id": dn.id,
            "category": dn.category or "campus_broadcast",
            "severity": "info",
            "title": dn.title,
            "message": dn.message,
            "created_at": dn.created_at.isoformat() if dn.created_at else None,
        })
    if s_ids:
        active_warnings = db.query(StudentEarlyWarning).filter(
            StudentEarlyWarning.student_id.in_(s_ids),
            StudentEarlyWarning.status == "active",
        ).order_by(StudentEarlyWarning.detected_at.desc()).limit(10).all()
        for w in active_warnings:
            notes.append({
                "id": f"warn-{w.id}",
                "category": "warning",
                "severity": w.severity,
                "title": f"Early Warning ({w.category.title()})",
                "message": w.reason,
                "created_at": w.detected_at.isoformat() if w.detected_at else None,
            })

        resumes = db.query(StudentResume).filter(StudentResume.operator_id.in_(s_ids)).all()
        reviewed = {r.resume_id for r in db.query(ResumeReview).filter(ResumeReview.faculty_id == faculty.id).all()}
        pending_res = [r for r in resumes if r.id not in reviewed]
        if pending_res:
            notes.append({
                "id": "pending-resumes",
                "category": "resume",
                "severity": "medium",
                "title": f"{len(pending_res)} Pending Resume Review(s)",
                "message": "Assigned students have uploaded resumes awaiting faculty feedback.",
                "created_at": pending_res[0].uploaded_at.isoformat() if pending_res[0].uploaded_at else None,
            })

        goals_await = db.query(StudentGoal).filter(
            StudentGoal.student_id.in_(s_ids),
            StudentGoal.status == "awaiting_review",
        ).count()
        if goals_await:
            notes.append({
                "id": "goals-awaiting",
                "category": "goal",
                "severity": "low",
                "title": f"{goals_await} Goal(s) Awaiting Review",
                "message": "Assigned students submitted goals ready for faculty verification.",
                "created_at": _utcnow().isoformat(),
            })

    upcoming = db.query(MentorshipSession).filter(
        MentorshipSession.faculty_id == faculty.id,
        MentorshipSession.status == "scheduled",
    ).order_by(MentorshipSession.scheduled_at.asc()).limit(5).all()
    for m in upcoming:
        notes.append({
            "id": f"meet-{m.id}",
            "category": "mentorship",
            "severity": "low",
            "title": "Upcoming Mentorship Session",
            "message": m.agenda,
            "created_at": m.scheduled_at.isoformat() if m.scheduled_at else None,
        })
    return notes


# ── Student 360° Profile ─────────────────────────────────────────────────────
@router.get("/students/{student_id}/360", summary="Unified Student 360° intelligence profile (assigned students only)")
def get_student_360(
    student_id: str,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    student = _assert_assigned(db, faculty.id, student_id)
    stats = _student_cgpa_and_att(db, student.id)
    profile: Optional[StudentProfile] = stats["profile"]
    skills = db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).all()
    resumes = db.query(StudentResume).filter(StudentResume.operator_id == student.id).order_by(StudentResume.uploaded_at.desc()).all()
    roadmap = db.query(LearningRoadmap).filter(LearningRoadmap.operator_id == student.id).order_by(LearningRoadmap.updated_at.desc()).first()
    roadmap_items = db.query(LearningProgress).filter(LearningProgress.roadmap_id == roadmap.id).all() if roadmap else []
    guidance = db.query(LearningGuidanceNote).filter(LearningGuidanceNote.student_id == student.id, LearningGuidanceNote.faculty_id == faculty.id).order_by(LearningGuidanceNote.created_at.desc()).all()
    attempts = db.query(MockInterviewAttempt).filter(MockInterviewAttempt.operator_id == student.id).order_by(MockInterviewAttempt.created_at.desc()).all()
    warnings = db.query(StudentEarlyWarning).filter(StudentEarlyWarning.student_id == student.id).order_by(StudentEarlyWarning.detected_at.desc()).all()
    goals = db.query(StudentGoal).filter(StudentGoal.student_id == student.id).order_by(StudentGoal.created_at.desc()).all()
    sessions = db.query(MentorshipSession).filter(MentorshipSession.student_id == student.id, MentorshipSession.faculty_id == faculty.id).order_by(MentorshipSession.scheduled_at.desc()).all()

    done_rm = sum(1 for i in roadmap_items if i.status == "completed")
    return {
        "basic": {
            "id": student.id,
            "username": student.username,
            "full_name": student.full_name or student.username,
            "email": student.email,
            "phone": student.phone,
            "department": student.department,
            "roll_number": profile.roll_number if profile else None,
            "year": profile.year if profile else None,
            "semester": profile.semester if profile else None,
            "academic_period": profile.academic_period if profile else None,
            "career_goal": profile.career_goal if profile else None,
            "bio": profile.bio if profile else None,
        },
        "academics": {
            "cgpa": stats["cgpa"],
            "attendance_pct": stats["attendance_pct"],
            "records": [
                {
                    "id": r.id,
                    "semester": r.semester,
                    "subject_code": r.subject_code,
                    "subject_name": r.subject_name,
                    "credits": r.credits,
                    "internal_marks": r.internal_marks,
                    "external_marks": r.external_marks,
                    "grade_point": r.grade_point,
                    "entry_source": r.entry_source,
                }
                for r in stats["academics"]
            ],
            "attendance": [
                {
                    "id": a.id,
                    "semester": a.semester,
                    "subject_name": a.subject_name,
                    "classes_held": a.classes_held,
                    "classes_attended": a.classes_attended,
                    "attendance_pct": round((a.classes_attended / a.classes_held) * 100.0, 1) if a.classes_held > 0 else 0.0,
                }
                for a in stats["attendance"]
            ],
        },
        "skills": [{"id": s.id, "skill_name": s.skill_name, "proficiency": s.proficiency, "source": s.source} for s in skills],
        "resumes": [
            {
                "id": r.id,
                "original_filename": r.original_filename,
                "extracted_skills": r.extracted_skills or [],
                "missing_sections": r.missing_sections or [],
                "uploaded_at": r.uploaded_at.isoformat() if r.uploaded_at else None,
            }
            for r in resumes
        ],
        "interviews": [
            {
                "id": a.id,
                "category": a.category,
                "question_text": a.question_text,
                "rubric_score": a.rubric_score,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in attempts
        ],
        "learning": {
            "career_goal": roadmap.career_goal if roadmap else None,
            "completed_count": done_rm,
            "total_count": len(roadmap_items),
            "progress_pct": round((done_rm / len(roadmap_items)) * 100.0, 1) if roadmap_items else None,
            "items": [
                {"id": i.id, "domain": i.domain, "topic": i.topic, "target_week": i.target_week, "status": i.status}
                for i in roadmap_items
            ],
            "guidance": [
                {"id": g.id, "recommendation": g.recommendation, "resource_title": g.resource_title, "created_at": g.created_at.isoformat() if g.created_at else None}
                for g in guidance
            ],
        },
        "warnings": [
            {"id": w.id, "category": w.category, "severity": w.severity, "reason": w.reason, "status": w.status}
            for w in warnings
        ],
        "goals": [
            {"id": g.id, "title": g.title, "category": g.category, "status": g.status, "progress_pct": g.progress_pct}
            for g in goals
        ],
        "mentorship": [
            {"id": m.id, "scheduled_at": m.scheduled_at.isoformat() if m.scheduled_at else None, "agenda": m.agenda, "status": m.status, "summary": m.summary}
            for m in sessions
        ],
    }


# ── Academic Analytics & Placement Monitoring ────────────────────────────────
@router.get("/analytics/academics", summary="Class and subject-wise academic analytics for assigned students")
def get_academic_analytics(
    semester: Optional[int] = Query(default=None, ge=1, le=12),
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    s_ids = _assigned_student_ids(db, faculty.id)
    if not s_ids:
        return {"subject_averages": [], "attendance_distribution": [], "students": []}

    rq = db.query(AcademicRecord).filter(AcademicRecord.operator_id.in_(s_ids))
    if semester is not None:
        rq = rq.filter(AcademicRecord.semester == semester)
    records = rq.all()

    subj_buckets: Dict[str, Dict[str, Any]] = {}
    for r in records:
        key = r.subject_code
        b = subj_buckets.setdefault(key, {"subject_code": r.subject_code, "subject_name": r.subject_name, "internals": [], "gps": []})
        if r.internal_marks is not None:
            b["internals"].append(float(r.internal_marks))
        if r.grade_point is not None:
            b["gps"].append(float(r.grade_point))

    subject_averages = [
        {
            "subject_code": v["subject_code"],
            "subject_name": v["subject_name"],
            "avg_internal": round(sum(v["internals"]) / len(v["internals"]), 1) if v["internals"] else None,
            "avg_gp": round(sum(v["gps"]) / len(v["gps"]), 2) if v["gps"] else None,
            "count": len(v["internals"]) or len(v["gps"]),
        }
        for v in subj_buckets.values()
    ]

    students = db.query(Operator).filter(Operator.id.in_(s_ids)).all()
    att_dist = {"below_75": 0, "between_75_85": 0, "above_85": 0, "no_data": 0}
    student_rows = []
    for s in students:
        st = _student_cgpa_and_att(db, s.id)
        pct = st["attendance_pct"]
        if pct is None:
            att_dist["no_data"] += 1
        elif pct < 75:
            att_dist["below_75"] += 1
        elif pct <= 85:
            att_dist["between_75_85"] += 1
        else:
            att_dist["above_85"] += 1
        student_rows.append({
            "student_id": s.id,
            "name": s.full_name or s.username,
            "cgpa": st["cgpa"],
            "attendance_pct": pct,
        })

    return {
        "subject_averages": subject_averages,
        "attendance_distribution": [
            {"bucket": "< 75%", "count": att_dist["below_75"]},
            {"bucket": "75% – 85%", "count": att_dist["between_75_85"]},
            {"bucket": "> 85%", "count": att_dist["above_85"]},
            {"bucket": "No data", "count": att_dist["no_data"]},
        ],
        "students": student_rows,
    }


@router.get("/placement/overview", summary="Placement readiness criteria overview (no arbitrary AI scores)")
def get_placement_overview(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    s_ids = _assigned_student_ids(db, faculty.id)
    companies = db.query(Company).all()
    rows = []
    if s_ids:
        students = db.query(Operator).filter(Operator.id.in_(s_ids)).all()
        for s in students:
            st = _student_cgpa_and_att(db, s.id)
            skills = [sk.skill_name for sk in db.query(StudentSkill).filter(StudentSkill.operator_id == s.id).all()]
            res_count = db.query(StudentResume).filter(StudentResume.operator_id == s.id).count()
            attempts = db.query(MockInterviewAttempt).filter(MockInterviewAttempt.operator_id == s.id).all()
            avg_int = round(sum(a.rubric_score for a in attempts) / len(attempts), 1) if attempts else None
            rows.append({
                "student_id": s.id,
                "name": s.full_name or s.username,
                "department": s.department,
                "cgpa": st["cgpa"],
                "attendance_pct": st["attendance_pct"],
                "skills": skills,
                "career_goal": st["profile"].career_goal if st["profile"] else None,
                "resume_uploaded": res_count > 0,
                "interview_attempts": len(attempts),
                "avg_interview_score": avg_int,
            })
    return {
        "students": rows,
        "companies": [
            {
                "id": c.id,
                "name": c.name,
                "target_role": c.target_role,
                "min_gpa": float(c.min_gpa),
                "min_attendance": float(c.min_attendance),
                "required_skills": c.required_skills_list,
                "package_lpa": float(c.package_lpa),
            }
            for c in companies
        ],
    }


@router.get("/export/cohort.csv", summary="Export assigned student cohort metrics as CSV")
def export_faculty_cohort_csv(
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    assigned_ids = _assigned_student_ids(db, faculty.id)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["student_id", "name", "email", "department", "cgpa", "attendance_pct", "skills_count", "resume_uploaded", "interview_attempts"])
    for sid in assigned_ids:
        op = db.query(Operator).filter(Operator.id == sid).first()
        if not op:
            continue
        st = _student_cgpa_and_att(db, sid)
        skills_count = db.query(StudentSkill).filter(StudentSkill.operator_id == sid).count()
        res_count = db.query(StudentResume).filter(StudentResume.operator_id == sid).count()
        int_count = db.query(MockInterviewAttempt).filter(MockInterviewAttempt.operator_id == sid).count()
        writer.writerow([
            op.id,
            op.full_name or op.username,
            op.email or "",
            op.department or "",
            st["cgpa"] if st["cgpa"] is not None else "",
            st["attendance_pct"] if st["attendance_pct"] is not None else "",
            skills_count,
            "yes" if res_count > 0 else "no",
            int_count,
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=faculty_cohort.csv"},
    )


# ── Resume Review & Feedback ─────────────────────────────────────────────────
@router.get("/resumes", summary="List submitted resumes from assigned students")
def list_assigned_resumes(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    s_ids = _assigned_student_ids(db, faculty.id)
    if not s_ids:
        return []
    students = {s.id: (s.full_name or s.username) for s in db.query(Operator).filter(Operator.id.in_(s_ids)).all()}
    resumes = db.query(StudentResume).filter(StudentResume.operator_id.in_(s_ids)).order_by(
        StudentResume.is_placement_ready.desc(),
        StudentResume.uploaded_at.desc(),
    ).all()
    out = []
    for r in resumes:
        reviews = db.query(ResumeReview).filter(ResumeReview.resume_id == r.id).order_by(ResumeReview.reviewed_at.desc()).all()
        latest_rev = reviews[0] if reviews else None
        analysis = r.last_analysis or {}
        out.append({
            "id": r.id,
            "student_id": r.operator_id,
            "student_name": students.get(r.operator_id, r.operator_id),
            "original_filename": r.original_filename,
            "size_bytes": r.size_bytes,
            "extracted_skills": r.extracted_skills or [],
            "missing_sections": r.missing_sections or [],
            "ai_analysis": r.last_analysis,
            "ats_score": analysis.get("score"),
            "ats_grade": analysis.get("grade"),
            "is_placement_ready": bool(r.is_placement_ready),
            "placement_target": r.placement_target,
            "shared_with_faculty_at": r.shared_with_faculty_at.isoformat() if r.shared_with_faculty_at else None,
            "uploaded_at": r.uploaded_at.isoformat() if r.uploaded_at else None,
            "review_status": latest_rev.status if latest_rev else "pending_review",
            "reviews": [
                {
                    "id": rv.id,
                    "status": rv.status,
                    "comments": rv.comments,
                    "suggestions": rv.suggestions,
                    "reviewed_at": rv.reviewed_at.isoformat() if rv.reviewed_at else None,
                }
                for rv in reviews
            ],
        })
    return out


@router.get("/resumes/{resume_id}/download", summary="Download an assigned student's saved PDF resume")
def download_assigned_resume(
    resume_id: str,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    from pathlib import Path
    resume = db.query(StudentResume).filter(StudentResume.id == resume_id).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    _assert_assigned(db, faculty.id, resume.operator_id)
    storage_dir = Path(__file__).resolve().parents[3] / "storage" / "student_resumes"
    file_path = storage_dir / resume.storage_filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Resume PDF file not found on server.")
    return FileResponse(path=str(file_path), media_type="application/pdf", filename=resume.original_filename)


@router.post("/resumes/{resume_id}/review", status_code=201, summary="Submit faculty resume review (distinct from AI suggestions)")
def submit_resume_review(
    resume_id: str,
    body: ResumeReviewCreate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    resume = db.query(StudentResume).filter(StudentResume.id == resume_id).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    _assert_assigned(db, faculty.id, resume.operator_id)

    review = ResumeReview(
        resume_id=resume.id,
        faculty_id=faculty.id,
        status=body.status,
        comments=body.comments.strip(),
        suggestions=(body.suggestions or "").strip() or None,
    )
    db.add(review)
    _notify_student(
        db,
        resume.operator_id,
        f"Resume review: {body.status.replace('_', ' ').title()}",
        f"{faculty.full_name or faculty.username} reviewed {resume.original_filename}: {body.comments[:200]}",
        "placement",
    )
    db.commit()
    db.refresh(review)
    _audit(db, faculty, "RESUME_REVIEWED", f"Reviewed resume {resume.id} with status {body.status}", metadata={"student_id": resume.operator_id})
    return {"id": review.id, "status": review.status, "reviewed_at": review.reviewed_at.isoformat()}


# ── Mock Interview Evaluation ────────────────────────────────────────────────
@router.get("/interviews", summary="List mock interview attempts from assigned students")
def list_assigned_interviews(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    s_ids = _assigned_student_ids(db, faculty.id)
    if not s_ids:
        return []
    students = {s.id: (s.full_name or s.username) for s in db.query(Operator).filter(Operator.id.in_(s_ids)).all()}
    attempts = db.query(MockInterviewAttempt).filter(MockInterviewAttempt.operator_id.in_(s_ids)).order_by(MockInterviewAttempt.created_at.desc()).all()
    out = []
    for a in attempts:
        evals = db.query(InterviewEvaluation).filter(InterviewEvaluation.attempt_id == a.id).order_by(InterviewEvaluation.evaluated_at.desc()).all()
        out.append({
            "id": a.id,
            "student_id": a.operator_id,
            "student_name": students.get(a.operator_id, a.operator_id),
            "category": a.category,
            "question_text": a.question_text,
            "answer_text": a.answer_text,
            "rubric_score": a.rubric_score,
            "created_at": a.created_at.isoformat() if a.created_at else None,
            "evaluations": [
                {
                    "id": ev.id,
                    "technical_score": ev.technical_score,
                    "problem_solving_score": ev.problem_solving_score,
                    "communication_score": ev.communication_score,
                    "logical_thinking_score": ev.logical_thinking_score,
                    "confidence_score": ev.confidence_score,
                    "feedback": ev.feedback,
                    "recommended_topics": ev.recommended_topics,
                    "evaluated_at": ev.evaluated_at.isoformat() if ev.evaluated_at else None,
                }
                for ev in evals
            ],
        })
    return out


@router.post("/interviews/{attempt_id}/evaluate", status_code=201, summary="Submit faculty evaluation for a mock interview attempt")
def evaluate_interview(
    attempt_id: str,
    body: InterviewEvalCreate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    attempt = db.query(MockInterviewAttempt).filter(MockInterviewAttempt.id == attempt_id).first()
    if not attempt:
        raise HTTPException(status_code=404, detail="Interview attempt not found.")
    _assert_assigned(db, faculty.id, attempt.operator_id)

    ev = InterviewEvaluation(
        attempt_id=attempt.id,
        faculty_id=faculty.id,
        technical_score=body.technical_score,
        problem_solving_score=body.problem_solving_score,
        communication_score=body.communication_score,
        logical_thinking_score=body.logical_thinking_score,
        confidence_score=body.confidence_score,
        feedback=body.feedback.strip(),
        recommended_topics=(body.recommended_topics or "").strip() or None,
    )
    db.add(ev)
    _notify_student(
        db,
        attempt.operator_id,
        "Mock interview evaluated",
        f"{faculty.full_name or faculty.username} submitted feedback on your {attempt.category.upper()} practice answer.",
        "interview",
    )
    db.commit()
    db.refresh(ev)
    _audit(db, faculty, "INTERVIEW_EVALUATED", f"Evaluated interview attempt {attempt.id}", metadata={"student_id": attempt.operator_id})
    return {"id": ev.id, "evaluated_at": ev.evaluated_at.isoformat()}


# ── Learning Progress & Guidance ─────────────────────────────────────────────
@router.get("/learning", summary="View learning roadmaps and progress of assigned students")
def get_learning_overview(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    s_ids = _assigned_student_ids(db, faculty.id)
    if not s_ids:
        return []
    students = db.query(Operator).filter(Operator.id.in_(s_ids)).all()
    out = []
    for s in students:
        rm = db.query(LearningRoadmap).filter(LearningRoadmap.operator_id == s.id).order_by(LearningRoadmap.updated_at.desc()).first()
        items = (
            db.query(LearningProgress)
            .filter(LearningProgress.roadmap_id == rm.id)
            .order_by(LearningProgress.target_week.asc(), LearningProgress.domain.asc())
            .all()
            if rm else []
        )
        done = sum(1 for i in items if i.status == "completed")
        notes = db.query(LearningGuidanceNote).filter(LearningGuidanceNote.student_id == s.id, LearningGuidanceNote.faculty_id == faculty.id).order_by(LearningGuidanceNote.created_at.desc()).all()
        out.append({
            "student_id": s.id,
            "student_name": s.full_name or s.username,
            "roadmap_id": rm.id if rm else None,
            "career_goal": rm.career_goal if rm else None,
            "completed_count": done,
            "total_count": len(items),
            "progress_pct": round((done / len(items)) * 100.0, 1) if items else None,
            "items": [
                {
                    "id": i.id,
                    "domain": i.domain,
                    "topic": i.topic,
                    "target_week": i.target_week,
                    "is_skill_gap": i.is_skill_gap,
                    "status": i.status,
                }
                for i in items
            ],
            "guidance": [
                {"id": n.id, "recommendation": n.recommendation, "resource_title": n.resource_title, "resource_url": n.resource_url, "created_at": n.created_at.isoformat() if n.created_at else None}
                for n in notes
            ],
        })
    return out


@router.post("/learning/guidance", status_code=201, summary="Add faculty learning guidance note for an assigned student")
def add_learning_guidance(
    body: GuidanceCreate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    _assert_assigned(db, faculty.id, body.student_id)
    note = LearningGuidanceNote(
        student_id=body.student_id,
        faculty_id=faculty.id,
        roadmap_id=body.roadmap_id,
        recommendation=body.recommendation.strip(),
        resource_title=(body.resource_title or "").strip() or None,
        resource_url=(body.resource_url or "").strip() or None,
    )
    db.add(note)
    _notify_student(
        db,
        body.student_id,
        "New learning guidance from faculty",
        body.recommendation[:200],
        "academic",
    )
    db.commit()
    db.refresh(note)
    return {"id": note.id, "created_at": note.created_at.isoformat()}


# ── Early Warning System & Interventions ─────────────────────────────────────
@router.get("/warnings", summary="List early warnings for assigned students")
def list_warnings(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    s_ids = _assigned_student_ids(db, faculty.id)
    if not s_ids:
        return []
    students = {s.id: (s.full_name or s.username) for s in db.query(Operator).filter(Operator.id.in_(s_ids)).all()}
    rows = db.query(StudentEarlyWarning).filter(StudentEarlyWarning.student_id.in_(s_ids)).order_by(StudentEarlyWarning.detected_at.desc()).all()
    out = []
    for w in rows:
        reviews = db.query(WarningReview).filter(WarningReview.warning_id == w.id).order_by(WarningReview.created_at.desc()).all()
        out.append({
            "id": w.id,
            "student_id": w.student_id,
            "student_name": students.get(w.student_id, w.student_id),
            "category": w.category,
            "severity": w.severity,
            "reason": w.reason,
            "evidence": w.evidence_json,
            "recommended_action": w.recommended_action,
            "status": w.status,
            "detected_at": w.detected_at.isoformat() if w.detected_at else None,
            "reviews": [
                {"id": rv.id, "action": rv.action, "comment": rv.comment, "created_at": rv.created_at.isoformat() if rv.created_at else None}
                for rv in reviews
            ],
        })
    return out


@router.post("/warnings/evaluate", summary="Run explainable early-warning checks strictly from actual records")
def evaluate_early_warnings(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    s_ids = _assigned_student_ids(db, faculty.id)
    created = 0

    def _ensure_warning(student_id: str, category: str, severity: str, rule_key: str, reason: str, evidence: dict, action: str) -> None:
        nonlocal created
        exists = db.query(StudentEarlyWarning).filter(
            StudentEarlyWarning.student_id == student_id,
            StudentEarlyWarning.rule_key == rule_key,
            StudentEarlyWarning.status == "active",
        ).first()
        if exists:
            return
        db.add(StudentEarlyWarning(
            student_id=student_id,
            category=category,
            severity=severity,
            rule_key=rule_key,
            reason=reason,
            evidence_json=evidence,
            recommended_action=action,
            status="active",
        ))
        created += 1

    for sid in s_ids:
        st = _student_cgpa_and_att(db, sid)
        if st["attendance_pct"] is not None and st["attendance_pct"] < 75.0:
            sev = "high" if st["attendance_pct"] < 65.0 else "medium"
            _ensure_warning(
                sid, "attendance", sev, "att_below_75",
                f"Recorded attendance is {st['attendance_pct']}% (below 75% threshold).",
                {"attendance_pct": st["attendance_pct"], "attended": st["classes_attended"], "held": st["classes_held"]},
                "Schedule a check-in to understand absences and plan catch-up attendance.",
            )
        if st["cgpa"] is not None and st["cgpa"] < 6.0:
            sev = "high" if st["cgpa"] < 5.0 else "medium"
            _ensure_warning(
                sid, "academic", sev, "cgpa_below_6",
                f"Recorded CGPA is {st['cgpa']} (below 6.0 academic support threshold).",
                {"cgpa": st["cgpa"]},
                "Review difficult subjects and assign targeted academic support.",
            )
        res_count = db.query(StudentResume).filter(StudentResume.operator_id == sid).count()
        if res_count == 0:
            _ensure_warning(
                sid, "placement", "low", "missing_resume",
                "No resume has been uploaded yet.",
                {"resume_count": 0},
                "Encourage the student to upload a draft PDF resume for feedback.",
            )
        rm = db.query(LearningRoadmap).filter(LearningRoadmap.operator_id == sid).first()
        if rm:
            items = db.query(LearningProgress).filter(LearningProgress.roadmap_id == rm.id).all()
            if items and all(i.status == "pending" for i in items):
                _ensure_warning(
                    sid, "learning", "low", "roadmap_no_progress",
                    "Learning roadmap exists, but no milestones have been started or completed.",
                    {"total_items": len(items), "completed": 0},
                    "Check in on weekly learning targets and offer guidance.",
                )

    db.commit()
    return {"created": created, "students_checked": len(s_ids)}


@router.post("/warnings/{warning_id}/review", status_code=201, summary="Review, resolve, or dismiss an early warning")
def review_warning(
    warning_id: str,
    body: WarningReviewCreate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    w = db.query(StudentEarlyWarning).filter(StudentEarlyWarning.id == warning_id).first()
    if not w:
        raise HTTPException(status_code=404, detail="Warning not found.")
    _assert_assigned(db, faculty.id, w.student_id)

    db.add(WarningReview(
        warning_id=w.id,
        faculty_id=faculty.id,
        action=body.action,
        comment=body.comment.strip(),
        follow_up_date=body.follow_up_date,
    ))
    w.status = "resolved" if body.action == "resolved" else ("dismissed" if body.action == "dismissed" else "reviewed")
    w.updated_at = _utcnow()
    db.commit()
    _audit(db, faculty, "EARLY_WARNING_REVIEWED", f"Warning {w.id} action={body.action}", metadata={"student_id": w.student_id})
    return {"id": w.id, "status": w.status}


@router.post("/interventions", status_code=201, summary="Create a student intervention record")
def create_intervention(
    body: InterventionCreate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    _assert_assigned(db, faculty.id, body.student_id)
    row = StudentIntervention(
        student_id=body.student_id,
        faculty_id=faculty.id,
        warning_id=body.warning_id,
        title=body.title.strip(),
        description=body.description.strip(),
        follow_up_date=body.follow_up_date,
        status="open",
    )
    db.add(row)
    _notify_student(db, body.student_id, f"Support plan: {row.title}", row.description or "Your faculty mentor created an intervention follow-up.", "academic")
    db.commit()
    db.refresh(row)
    _audit(db, faculty, "INTERVENTION_CREATED", f"Created intervention {row.id}", metadata={"student_id": body.student_id})
    return {"id": row.id, "status": row.status}


# ── Smart Mentorship Management ──────────────────────────────────────────────
@router.get("/mentorship/sessions", summary="List mentorship sessions (includes private faculty notes)")
def list_mentorship_sessions(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    s_ids = set(_assigned_student_ids(db, faculty.id))
    students = {s.id: (s.full_name or s.username) for s in db.query(Operator).filter(Operator.role == "student").all()}
    sessions = db.query(MentorshipSession).filter(MentorshipSession.faculty_id == faculty.id).order_by(MentorshipSession.scheduled_at.desc()).all()
    out = []
    for m in sessions:
        if m.student_id not in s_ids:
            continue
        actions = db.query(MentorshipAction).filter(MentorshipAction.session_id == m.id).all()
        out.append({
            "id": m.id,
            "student_id": m.student_id,
            "student_name": students.get(m.student_id, m.student_id),
            "scheduled_at": m.scheduled_at.isoformat() if m.scheduled_at else None,
            "agenda": m.agenda,
            "summary": m.summary,
            "private_notes": m.private_notes,
            "next_follow_up_at": m.next_follow_up_at.isoformat() if m.next_follow_up_at else None,
            "status": m.status,
            "actions": [
                {
                    "id": a.id,
                    "action_item": a.action_item,
                    "due_date": a.due_date.isoformat() if a.due_date else None,
                    "status": a.status,
                    "shared_with_student": a.shared_with_student,
                }
                for a in actions
            ],
        })
    return out


@router.post("/mentorship/sessions", status_code=201, summary="Schedule a mentorship session with an assigned student")
def create_mentorship_session(
    body: MentorshipSessionCreate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    _assert_assigned(db, faculty.id, body.student_id)
    session = MentorshipSession(
        student_id=body.student_id,
        faculty_id=faculty.id,
        scheduled_at=body.scheduled_at,
        agenda=body.agenda.strip(),
        summary=(body.summary or "").strip() or None,
        private_notes=(body.private_notes or "").strip() or None,
        next_follow_up_at=body.next_follow_up_at,
        status="scheduled",
    )
    db.add(session)
    _notify_student(
        db,
        body.student_id,
        "Mentorship meeting scheduled",
        f"Agenda: {session.agenda} on {body.scheduled_at.strftime('%Y-%m-%d %H:%M')}.",
        "academic",
    )
    db.commit()
    db.refresh(session)
    _audit(db, faculty, "MENTORSHIP_SCHEDULED", f"Scheduled session {session.id}", metadata={"student_id": body.student_id})
    return {"id": session.id, "status": session.status}


@router.patch("/mentorship/sessions/{session_id}", summary="Update mentorship session summary, status, or private notes")
def update_mentorship_session(
    session_id: str,
    body: MentorshipSessionUpdate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    session = db.query(MentorshipSession).filter(
        MentorshipSession.id == session_id,
        MentorshipSession.faculty_id == faculty.id,
    ).first()
    if not session:
        raise HTTPException(status_code=404, detail="Mentorship session not found.")
    if body.status is not None:
        session.status = body.status
        if body.status == "completed":
            _notify_student(
                db,
                session.student_id,
                f"Mentorship completed: {session.agenda}",
                (body.summary or session.summary or "Your mentor has completed the session.").strip()[:200],
                "academic",
            )
        elif body.status == "cancelled":
            _notify_student(
                db,
                session.student_id,
                f"Mentorship cancelled: {session.agenda}",
                "This scheduled mentorship session was cancelled by your faculty mentor.",
                "academic",
            )
    if body.summary is not None:
        session.summary = body.summary.strip() or None
    if body.private_notes is not None:
        session.private_notes = body.private_notes.strip() or None
    if body.next_follow_up_at is not None:
        session.next_follow_up_at = body.next_follow_up_at
    db.commit()
    return {"id": session.id, "status": session.status}


class MentorshipActionUpdate(BaseModel):
    status: str = Field(..., pattern="^(pending|in_progress|completed)$")


@router.patch("/mentorship/actions/{action_id}", summary="Update mentorship action item status")
def update_mentorship_action(
    action_id: str,
    body: MentorshipActionUpdate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    action = db.query(MentorshipAction).filter(MentorshipAction.id == action_id).first()
    if not action:
        raise HTTPException(status_code=404, detail="Action item not found.")
    session = db.query(MentorshipSession).filter(
        MentorshipSession.id == action.session_id,
        MentorshipSession.faculty_id == faculty.id,
    ).first()
    if not session:
        raise HTTPException(status_code=403, detail="Not authorized for this action item.")
    action.status = body.status
    db.commit()
    return {"id": action.id, "status": action.status}


@router.post("/mentorship/sessions/{session_id}/actions", status_code=201, summary="Add an action item to a mentorship session")
def add_mentorship_action(
    session_id: str,
    body: MentorshipActionCreate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    session = db.query(MentorshipSession).filter(
        MentorshipSession.id == session_id,
        MentorshipSession.faculty_id == faculty.id,
    ).first()
    if not session:
        raise HTTPException(status_code=404, detail="Mentorship session not found.")
    action = MentorshipAction(
        session_id=session.id,
        student_id=session.student_id,
        action_item=body.action_item.strip(),
        due_date=body.due_date,
        shared_with_student=body.shared_with_student,
    )
    db.add(action)
    if body.shared_with_student:
        _notify_student(
            db,
            session.student_id,
            f"New mentorship action: {session.agenda}",
            action.action_item[:200],
            "academic",
        )
    db.commit()
    db.refresh(action)
    return {"id": action.id, "status": action.status}


class FacultyGoalAssign(BaseModel):
    student_id: str
    title: str = Field(..., min_length=2, max_length=180)
    description: Optional[str] = Field(default=None, max_length=1500)
    category: str = Field(default="skill", max_length=40)
    target_date: Optional[datetime] = None
    milestones: List[str] = Field(default_factory=list, max_length=15)


@router.post("/goals", status_code=201, summary="Assign a new goal with milestones to an assigned student")
def assign_student_goal(
    body: FacultyGoalAssign,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    _assert_assigned(db, faculty.id, body.student_id)
    goal = StudentGoal(
        student_id=body.student_id,
        title=body.title.strip(),
        description=(body.description or "").strip() or None,
        category=body.category.strip().lower(),
        target_date=body.target_date,
        status="in_progress",
        progress_pct=0.0,
    )
    db.add(goal)
    db.flush()
    for raw_m in body.milestones:
        title = raw_m.strip()
        if title:
            db.add(StudentGoalMilestone(goal_id=goal.id, title=title[:180], is_completed=False))
    _notify_student(
        db,
        body.student_id,
        f"New goal assigned: {goal.title}",
        (goal.description or f"Category: {goal.category}. Open Mentorship & Goals to track progress.")[:200],
        "academic",
    )
    db.commit()
    db.refresh(goal)
    _audit(db, faculty, "GOAL_ASSIGNED", f"Assigned goal {goal.id}", metadata={"student_id": body.student_id})
    return {"id": goal.id, "status": goal.status}


# ── Student Goal Monitoring ──────────────────────────────────────────────────
@router.get("/goals", summary="List goals of assigned students")
def list_assigned_goals(faculty: Operator = Depends(get_current_faculty), db: Session = Depends(get_db)):
    s_ids = _assigned_student_ids(db, faculty.id)
    if not s_ids:
        return []
    students = {s.id: (s.full_name or s.username) for s in db.query(Operator).filter(Operator.id.in_(s_ids)).all()}
    goals = db.query(StudentGoal).filter(StudentGoal.student_id.in_(s_ids)).order_by(StudentGoal.updated_at.desc()).all()
    out = []
    for g in goals:
        ms = db.query(StudentGoalMilestone).filter(StudentGoalMilestone.goal_id == g.id).all()
        fb = db.query(GoalFeedback).filter(GoalFeedback.goal_id == g.id).order_by(GoalFeedback.created_at.desc()).all()
        out.append({
            "id": g.id,
            "student_id": g.student_id,
            "student_name": students.get(g.student_id, g.student_id),
            "title": g.title,
            "description": g.description,
            "category": g.category,
            "target_date": g.target_date.isoformat() if g.target_date else None,
            "progress_pct": g.progress_pct,
            "status": g.status,
            "evidence_text": g.evidence_text,
            "milestones": [{"id": m.id, "title": m.title, "is_completed": m.is_completed} for m in ms],
            "feedback": [
                {"id": f.id, "comment": f.comment, "status_after": f.status_after, "verified": f.verified, "created_at": f.created_at.isoformat() if f.created_at else None}
                for f in fb
            ],
        })
    return out


@router.post("/goals/{goal_id}/feedback", status_code=201, summary="Provide faculty feedback / verification on a student goal")
def add_goal_feedback(
    goal_id: str,
    body: GoalFeedbackCreate,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    goal = db.query(StudentGoal).filter(StudentGoal.id == goal_id).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found.")
    _assert_assigned(db, faculty.id, goal.student_id)

    fb = GoalFeedback(
        goal_id=goal.id,
        faculty_id=faculty.id,
        comment=body.comment.strip(),
        status_after=body.status_after,
        verified=body.verified,
    )
    db.add(fb)
    if body.status_after:
        goal.status = body.status_after
        if body.status_after == "completed" and body.verified:
            goal.progress_pct = 100.0
    goal.updated_at = _utcnow()
    _notify_student(db, goal.student_id, f"Goal feedback: {goal.title}", body.comment[:200], "academic")
    db.commit()
    db.refresh(fb)
    _audit(db, faculty, "GOAL_FEEDBACK_SUBMITTED", f"Reviewed goal {goal.id}", metadata={"student_id": goal.student_id, "verified": body.verified})
    return {"id": fb.id, "status": goal.status}


# ── AI Faculty Assistant (PS3 Firewall + Scoped Assigned-Student Context) ────
@router.post("/assistant", summary="Scoped AI Faculty Assistant screened by PS3 SafetyGuard")
def faculty_assistant(
    body: FacultyAssistantRequest,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    question = body.question.strip()
    # 1. PS3 threat & prompt-injection firewall check
    for pattern, label in _THREAT_PATTERNS:
        if pattern.search(question):
            _audit(db, faculty, "FACULTY_AI_BLOCKED", f"Blocked query ({label})", severity="high", metadata={"reason": label})
            return {
                "answer": f"Action blocked by AMYPO Safety Firewall: disallowed query pattern detected ({label}).",
                "blocked": True,
                "evidence": [],
            }

    s_ids = _assigned_student_ids(db, faculty.id)
    if body.student_id:
        _assert_assigned(db, faculty.id, body.student_id)
        s_ids = [body.student_id]

    if not s_ids:
        return {
            "answer": "You currently have no assigned students. Assign students from the Student 360° Roster to query real academic, attendance, warning, and placement data.",
            "blocked": False,
            "evidence": [],
        }

    students = db.query(Operator).filter(Operator.id.in_(s_ids)).all()
    q_low = question.lower()
    evidence: List[Dict[str, str]] = []
    lines: List[str] = []

    if re.search(r"attendance|absent|low attend", q_low):
        flagged = []
        for s in students:
            st = _student_cgpa_and_att(db, s.id)
            if st["attendance_pct"] is not None and st["attendance_pct"] < 75.0:
                flagged.append((s.full_name or s.username, st["attendance_pct"]))
                evidence.append({"record_id": f"ATT-{s.username}", "detail": f"{s.full_name or s.username}: {st['attendance_pct']}% ({st['classes_attended']}/{st['classes_held']})"})
        lines.append(
            f"{len(flagged)} assigned student(s) have attendance below 75%: "
            + ", ".join(f"{n} ({p}%)" for n, p in flagged)
            if flagged else "No assigned students currently have recorded attendance below 75%."
        )
    elif re.search(r"warning|risk|struggl|attention|mentor", q_low):
        warnings = db.query(StudentEarlyWarning).filter(StudentEarlyWarning.student_id.in_(s_ids), StudentEarlyWarning.status == "active").all()
        s_map = {s.id: (s.full_name or s.username) for s in students}
        for w in warnings:
            evidence.append({"record_id": f"WARN-{w.id[:8]}", "detail": f"{s_map.get(w.student_id, w.student_id)} [{w.severity.upper()}] {w.reason}"})
        lines.append(
            f"There are {len(warnings)} active early warning(s) across your assigned students."
            if warnings else "There are currently no active early warnings for your assigned students."
        )
    elif re.search(r"goal|incomplete|milestone", q_low):
        goals = db.query(StudentGoal).filter(StudentGoal.student_id.in_(s_ids), StudentGoal.status != "completed").all()
        s_map = {s.id: (s.full_name or s.username) for s in students}
        for g in goals:
            evidence.append({"record_id": f"GOAL-{g.id[:8]}", "detail": f"{s_map.get(g.student_id, g.student_id)}: {g.title} ({g.status}, {g.progress_pct}%)"})
        lines.append(f"{len(goals)} incomplete student goal(s) found across your assigned cohort.")
    elif re.search(r"resume|placement|skill", q_low):
        for s in students:
            rc = db.query(StudentResume).filter(StudentResume.operator_id == s.id).count()
            sk = [x.skill_name for x in db.query(StudentSkill).filter(StudentSkill.operator_id == s.id).all()]
            evidence.append({"record_id": f"PLC-{s.username}", "detail": f"{s.full_name or s.username}: resumes={rc}, skills={', '.join(sk) if sk else 'none'}"})
        lines.append(f"Placement snapshot prepared from actual records for {len(students)} assigned student(s).")
    else:
        cgpas = []
        atts = []
        for s in students:
            st = _student_cgpa_and_att(db, s.id)
            if st["cgpa"] is not None:
                cgpas.append(st["cgpa"])
            if st["attendance_pct"] is not None:
                atts.append(st["attendance_pct"])
            evidence.append({"record_id": f"STU-{s.username}", "detail": f"{s.full_name or s.username}: CGPA={st['cgpa'] if st['cgpa'] is not None else 'N/A'}, Attendance={st['attendance_pct'] if st['attendance_pct'] is not None else 'N/A'}%"})
        avg_c = round(sum(cgpas) / len(cgpas), 2) if cgpas else "N/A"
        avg_a = f"{round(sum(atts) / len(atts), 1)}%" if atts else "N/A"
        lines.append(f"Assigned cohort summary ({len(students)} student(s)): Average CGPA = {avg_c}, Average Attendance = {avg_a}. Ask about attendance, warnings, goals, or placement readiness for focused evidence.")

    return {
        "answer": " ".join(lines),
        "blocked": False,
        "evidence": evidence,
    }


class FacultyAnnouncementRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    message: str = Field(..., min_length=5, max_length=2000)
    category: str = Field(default="academic", max_length=40)
    send_email: bool = True


@router.post("/announcements", status_code=201, summary="Send an announcement (in-app + auto email) to assigned students")
def send_faculty_announcement(
    body: FacultyAnnouncementRequest,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    from app.core.notifications import send_email_async
    from app.student_models import StudentNotification

    s_ids = _assigned_student_ids(db, faculty.id)
    if not s_ids:
        raise HTTPException(status_code=400, detail="No assigned students found. Assign students first.")

    students = db.query(Operator).filter(Operator.id.in_(s_ids)).all()
    sender_name = faculty.full_name or faculty.username
    emails: List[str] = []
    allowed_cats = {"academic", "placement", "deadline", "interview", "system"}
    cat = body.category.strip().lower()
    if cat not in allowed_cats:
        cat = "academic"
    for stu in students:
        db.add(
            StudentNotification(
                operator_id=stu.id,
                title=f"[Faculty · {sender_name}] {body.title.strip()}"[:160],
                message=body.message.strip(),
                category=cat,
                is_read=False,
            )
        )
        if stu.email:
            emails.append(stu.email)

    db.commit()

    if body.send_email and emails:
        html = (
            f"<div style='font-family:sans-serif;max-width:560px;padding:16px;border:1px solid #ddd;border-radius:10px;'>"
            f"<p style='font-size:11px;text-transform:uppercase;color:#0F6B5B;font-weight:700;margin:0 0 6px;'>AMYPO Campus · Faculty Announcement</p>"
            f"<h2 style='color:#122620;margin:0 0 8px;'>{body.title.strip()}</h2>"
            f"<p style='font-size:14px;color:#3E524C;line-height:1.55;'>{body.message.strip()}</p>"
            f"<p style='font-size:12px;color:#6B7B75;margin-top:14px;'>From: {sender_name}</p>"
            f"</div>"
        )
        send_email_async(emails, f"[Faculty Announcement] {body.title.strip()}", html, body.message.strip())

    append_security_event(
        event_type="faculty_announcement",
        severity="info",
        source="faculty_portal",
        description=f"Faculty '{faculty.username}' sent announcement '{body.title.strip()}' to {len(students)} student(s).",
        db=db,
        operator_id=faculty.username,
    )
    return {
        "status": "sent",
        "notified_students": len(students),
        "emailed_recipients": len(emails) if body.send_email else 0,
    }
