"""AMYPO Campus Admin Directory & Oversight API.

Gives authenticated administrators (``operators:manage``) full read visibility
and necessary management controls over all Students and Faculty accounts,
including faculty-student mentorship assignments, account status, role updates,
and emergency password resets with session revocation.

All mutations are recorded in the SHA-256 hash-chained audit ledger.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import bcrypt
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit_chain import append_security_event
from app.core.auth import require_permission
from app.core.config import settings
from app.core.database import get_db
from app.faculty_models import (
    FacultyStudentAssignment,
    LeetCodeSnapshot,
    MentorshipSession,
    StudentEarlyWarning,
    StudentGoal,
)
from app.models import Operator, RefreshSession
from app.student_models import (
    AcademicRecord,
    AttendanceRecord,
    StudentNotification,
    StudentProfile,
    StudentResume,
)

router = APIRouter(prefix="/admin", tags=["Admin Directory & Oversight"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class AssignmentCreateRequest(BaseModel):
    faculty_id: str
    student_id: str
    course_name: Optional[str] = Field(default=None, max_length=120)
    semester: Optional[int] = Field(default=None, ge=1, le=12)


class AdminPasswordResetRequest(BaseModel):
    new_password: str = Field(..., min_length=8, max_length=128)


@router.get("/directory")
def get_admin_directory(
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_permission("operators:manage")),
) -> Dict[str, Any]:
    """Return full student & faculty rosters, assignments, and campus KPIs."""
    students_ops = (
        db.query(Operator)
        .filter(Operator.role == "student")
        .order_by(Operator.created_at.desc())
        .all()
    )
    faculty_ops = (
        db.query(Operator)
        .filter(Operator.role == "faculty")
        .order_by(Operator.created_at.desc())
        .all()
    )
    staff_map = {o.id: o for o in faculty_ops}
    student_map = {o.id: o for o in students_ops}

    profiles_by_op: Dict[str, StudentProfile] = {
        p.operator_id: p for p in db.query(StudentProfile).all()
    }

    # Latest GPA per student
    latest_gpa: Dict[str, float] = {}
    for rec in db.query(AcademicRecord).order_by(AcademicRecord.semester.asc()).all():
        val = getattr(rec, "cgpa", None) or getattr(rec, "gpa", None)
        if val is not None:
            latest_gpa[rec.operator_id] = float(val)

    # Attendance % per student
    att_totals: Dict[str, List[float]] = defaultdict(list)
    for rec in db.query(AttendanceRecord).all():
        pct = getattr(rec, "attendance_pct", None)
        if pct is not None:
            att_totals[rec.operator_id].append(float(pct))
    avg_att_by_student: Dict[str, float] = {
        sid: round(sum(vals) / len(vals), 1) for sid, vals in att_totals.items() if vals
    }

    # Active early warnings per student
    warnings_by_student: Dict[str, int] = defaultdict(int)
    for w in db.query(StudentEarlyWarning).filter(StudentEarlyWarning.status == "active").all():
        warnings_by_student[w.student_id] += 1

    # Goals & resumes counts per student
    goals_by_student: Dict[str, int] = defaultdict(int)
    for g in db.query(StudentGoal).all():
        goals_by_student[g.student_id] += 1

    resumes_by_student: Dict[str, int] = defaultdict(int)
    for r in db.query(StudentResume).all():
        resumes_by_student[r.operator_id] += 1

    # Active faculty-student assignments
    active_assignments = (
        db.query(FacultyStudentAssignment)
        .filter(FacultyStudentAssignment.is_active.is_(True))
        .all()
    )
    mentors_for_student: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    students_for_faculty: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for a in active_assignments:
        fac = staff_map.get(a.faculty_id)
        stu = student_map.get(a.student_id)
        if fac and stu:
            mentors_for_student[a.student_id].append({
                "faculty_id": fac.id,
                "name": fac.full_name or fac.username,
                "email": fac.email,
                "department": fac.department,
                "course_name": a.course_name,
            })
            students_for_faculty[a.faculty_id].append({
                "student_id": stu.id,
                "name": stu.full_name or stu.username,
                "email": stu.email,
                "department": stu.department,
                "course_name": a.course_name,
            })

    # Mentorship session counts per faculty
    sessions_by_faculty: Dict[str, int] = defaultdict(int)
    for ms in db.query(MentorshipSession).all():
        sessions_by_faculty[ms.faculty_id] += 1

    # Latest LeetCode snapshot per student
    lc_by_student: Dict[str, int] = {}
    for snap in db.query(LeetCodeSnapshot).order_by(LeetCodeSnapshot.synced_at.asc()).all():
        lc_by_student[snap.student_id] = snap.total_solved

    students_payload: List[Dict[str, Any]] = []
    gpa_vals: List[float] = []
    att_vals: List[float] = []
    for o in students_ops:
        prof = profiles_by_op.get(o.id)
        gpa = latest_gpa.get(o.id)
        att = avg_att_by_student.get(o.id)
        if gpa is not None:
            gpa_vals.append(gpa)
        if att is not None:
            att_vals.append(att)
        students_payload.append({
            "id": o.id,
            "username": o.username,
            "full_name": o.full_name or o.username,
            "email": o.email,
            "department": o.department or (getattr(prof, "department", None) if prof else None) or "Unassigned",
            "phone": o.phone,
            "role": o.role,
            "is_active": bool(o.is_active),
            "created_at": o.created_at.isoformat() if o.created_at else None,
            "reg_no": getattr(prof, "reg_no", None) if prof else None,
            "semester": getattr(prof, "semester", None) if prof else None,
            "leetcode_username": getattr(prof, "leetcode_username", None) if prof else None,
            "leetcode_solved": lc_by_student.get(o.id),
            "gpa": round(gpa, 2) if gpa is not None else None,
            "attendance_pct": att,
            "active_warnings": warnings_by_student.get(o.id, 0),
            "goals_count": goals_by_student.get(o.id, 0),
            "resumes_count": resumes_by_student.get(o.id, 0),
            "assigned_faculty": mentors_for_student.get(o.id, []),
        })

    faculty_payload: List[Dict[str, Any]] = []
    for o in faculty_ops:
        assigned_list = students_for_faculty.get(o.id, [])
        faculty_payload.append({
            "id": o.id,
            "username": o.username,
            "full_name": o.full_name or o.username,
            "email": o.email,
            "department": o.department or "Unassigned",
            "phone": o.phone,
            "role": o.role,
            "is_active": bool(o.is_active),
            "created_at": o.created_at.isoformat() if o.created_at else None,
            "assigned_students_count": len(assigned_list),
            "assigned_students": assigned_list,
            "mentorship_sessions_count": sessions_by_faculty.get(o.id, 0),
        })

    return {
        "summary": {
            "total_students": len(students_payload),
            "active_students": sum(1 for s in students_payload if s["is_active"]),
            "total_faculty": len(faculty_payload),
            "active_faculty": sum(1 for f in faculty_payload if f["is_active"]),
            "total_assignments": len(active_assignments),
            "active_warnings": sum(warnings_by_student.values()),
            "avg_gpa": round(sum(gpa_vals) / len(gpa_vals), 2) if gpa_vals else None,
            "avg_attendance": round(sum(att_vals) / len(att_vals), 1) if att_vals else None,
        },
        "students": students_payload,
        "faculty": faculty_payload,
    }


@router.get("/students/{student_id}")
def get_admin_student_detail(
    student_id: str,
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_permission("operators:manage")),
) -> Dict[str, Any]:
    """Return a detailed administrative view of a single student."""
    student = db.query(Operator).filter(Operator.id == student_id, Operator.role == "student").first()
    if not student:
        raise HTTPException(status_code=404, detail="Student account not found.")

    profile = db.query(StudentProfile).filter(StudentProfile.operator_id == student_id).first()
    academics = (
        db.query(AcademicRecord)
        .filter(AcademicRecord.operator_id == student_id)
        .order_by(AcademicRecord.semester.asc())
        .all()
    )
    warnings = (
        db.query(StudentEarlyWarning)
        .filter(StudentEarlyWarning.student_id == student_id)
        .order_by(StudentEarlyWarning.detected_at.desc())
        .limit(10)
        .all()
    )
    goals = (
        db.query(StudentGoal)
        .filter(StudentGoal.student_id == student_id)
        .order_by(StudentGoal.updated_at.desc())
        .limit(10)
        .all()
    )
    assignments = (
        db.query(FacultyStudentAssignment)
        .filter(
            FacultyStudentAssignment.student_id == student_id,
            FacultyStudentAssignment.is_active.is_(True),
        )
        .all()
    )
    assigned_faculty = []
    for a in assignments:
        fac = db.query(Operator).filter(Operator.id == a.faculty_id).first()
        if fac:
            assigned_faculty.append({
                "faculty_id": fac.id,
                "name": fac.full_name or fac.username,
                "email": fac.email,
                "department": fac.department,
                "course_name": a.course_name,
            })

    latest_snap = (
        db.query(LeetCodeSnapshot)
        .filter(LeetCodeSnapshot.student_id == student_id)
        .order_by(LeetCodeSnapshot.synced_at.desc())
        .first()
    )

    return {
        "student": {
            "id": student.id,
            "username": student.username,
            "full_name": student.full_name or student.username,
            "email": student.email,
            "department": student.department or "Unassigned",
            "phone": student.phone,
            "is_active": bool(student.is_active),
            "created_at": student.created_at.isoformat() if student.created_at else None,
            "leetcode_username": getattr(profile, "leetcode_username", None) if profile else None,
            "reg_no": getattr(profile, "reg_no", None) if profile else None,
            "semester": getattr(profile, "semester", None) if profile else None,
        },
        "assigned_faculty": assigned_faculty,
        "academics": [
            {
                "semester": a.semester,
                "gpa": float(a.gpa) if getattr(a, "gpa", None) is not None else None,
                "cgpa": float(a.cgpa) if getattr(a, "cgpa", None) is not None else None,
            }
            for a in academics
        ],
        "warnings": [
            {
                "id": w.id,
                "category": w.category,
                "severity": w.severity,
                "status": w.status,
                "reason": w.reason,
            }
            for w in warnings
        ],
        "goals": [
            {
                "id": g.id,
                "title": g.title,
                "status": g.status,
                "progress_pct": float(g.progress_pct or 0.0),
            }
            for g in goals
        ],
        "leetcode": (
            {
                "username": latest_snap.leetcode_username,
                "total_solved": latest_snap.total_solved,
                "easy_solved": latest_snap.easy_solved,
                "medium_solved": latest_snap.medium_solved,
                "hard_solved": latest_snap.hard_solved,
                "current_streak": latest_snap.current_streak,
                "synced_at": latest_snap.synced_at.isoformat() if latest_snap.synced_at else None,
            }
            if latest_snap
            else None
        ),
    }


@router.post("/assignments")
def assign_faculty_to_student(
    body: AssignmentCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_permission("operators:manage")),
) -> Dict[str, Any]:
    """Create or reactivate a faculty-student mentorship assignment."""
    faculty = db.query(Operator).filter(Operator.id == body.faculty_id, Operator.role == "faculty").first()
    if not faculty:
        raise HTTPException(status_code=404, detail="Faculty account not found.")
    student = db.query(Operator).filter(Operator.id == body.student_id, Operator.role == "student").first()
    if not student:
        raise HTTPException(status_code=404, detail="Student account not found.")

    existing = (
        db.query(FacultyStudentAssignment)
        .filter(
            FacultyStudentAssignment.faculty_id == body.faculty_id,
            FacultyStudentAssignment.student_id == body.student_id,
        )
        .first()
    )
    if existing:
        existing.is_active = True
        existing.ended_at = None
        if body.course_name is not None:
            existing.course_name = body.course_name
        if body.semester is not None:
            existing.semester = body.semester
        assignment = existing
    else:
        assignment = FacultyStudentAssignment(
            faculty_id=body.faculty_id,
            student_id=body.student_id,
            course_name=body.course_name or faculty.department,
            semester=body.semester,
            is_active=True,
        )
        db.add(assignment)

    db.add(StudentNotification(
        operator_id=student.id,
        title="Faculty mentor assigned",
        message=f"{faculty.full_name or faculty.username} has been assigned as your faculty mentor.",
        category="academic",
        is_read=False,
    ))

    append_security_event(
        event_type="faculty_student_assigned",
        severity="info",
        source="admin_directory",
        description=f"Admin '{admin.username}' assigned faculty '{faculty.username}' to student '{student.username}'.",
        db=db,
        operator_id=admin.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"faculty_id": faculty.id, "student_id": student.id},
    )
    db.commit()
    return {
        "status": "assigned",
        "faculty_id": faculty.id,
        "student_id": student.id,
        "course_name": assignment.course_name,
    }


@router.delete("/assignments/{faculty_id}/{student_id}")
def unassign_faculty_from_student(
    faculty_id: str,
    student_id: str,
    request: Request,
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_permission("operators:manage")),
) -> Dict[str, Any]:
    """Deactivate an existing faculty-student mentorship assignment."""
    existing = (
        db.query(FacultyStudentAssignment)
        .filter(
            FacultyStudentAssignment.faculty_id == faculty_id,
            FacultyStudentAssignment.student_id == student_id,
            FacultyStudentAssignment.is_active.is_(True),
        )
        .first()
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Active assignment not found.")

    existing.is_active = False
    existing.ended_at = _utcnow()

    append_security_event(
        event_type="faculty_student_unassigned",
        severity="medium",
        source="admin_directory",
        description=f"Admin '{admin.username}' removed assignment between faculty '{faculty_id}' and student '{student_id}'.",
        db=db,
        operator_id=admin.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"faculty_id": faculty_id, "student_id": student_id},
    )
    db.commit()
    return {"status": "unassigned", "faculty_id": faculty_id, "student_id": student_id}


@router.post("/operators/{operator_id}/reset-password")
def admin_reset_operator_password(
    operator_id: str,
    body: AdminPasswordResetRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_permission("operators:manage")),
) -> Dict[str, Any]:
    """Force-reset a student or faculty password and revoke active refresh sessions."""
    target = db.query(Operator).filter(Operator.id == operator_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Account not found.")
    if len(body.new_password) < settings.PASSWORD_MIN_LENGTH:
        raise HTTPException(
            status_code=422,
            detail=f"Password must be at least {settings.PASSWORD_MIN_LENGTH} characters long.",
        )

    target.password_hash = bcrypt.hashpw(
        body.new_password.encode("utf-8"),
        bcrypt.gensalt(rounds=12),
    ).decode("utf-8")

    # Immediately invalidate all active sessions so user must re-authenticate
    now = datetime.utcnow()
    active_sessions = (
        db.query(RefreshSession)
        .filter(RefreshSession.operator_id == target.id, RefreshSession.revoked_at.is_(None))
        .all()
    )
    for s in active_sessions:
        s.revoked_at = now
        s.replaced_by = "admin_password_reset"

    append_security_event(
        event_type="admin_password_reset",
        severity="high",
        source="admin_directory",
        description=f"Admin '{admin.username}' reset password for '{target.username}' and revoked {len(active_sessions)} session(s).",
        db=db,
        operator_id=admin.username,
        request_id=request.headers.get("X-Request-ID"),
        metadata_json={"target_operator_id": target.id, "revoked_sessions": len(active_sessions)},
    )
    db.commit()
    return {
        "status": "password_reset",
        "operator_id": target.id,
        "revoked_sessions": len(active_sessions),
    }


class AdminAnnouncementRequest(BaseModel):
    title: str = Field(..., min_length=3, max_length=160)
    message: str = Field(..., min_length=5, max_length=2500)
    audience: str = Field(default="all", pattern="^(all|students|faculty)$")
    send_email: bool = True


@router.get("/notifications/config")
def get_admin_notification_config(
    admin: Operator = Depends(require_permission("operators:manage")),
) -> Dict[str, Any]:
    """Inspect automatic email notification status and trigger policy."""
    from app.core.notifications import get_email_status

    return get_email_status()


@router.post("/notifications/test-email")
def send_admin_test_email(
    admin: Operator = Depends(require_permission("operators:manage")),
) -> Dict[str, Any]:
    """Send a live test email using the configured Resend API key."""
    from app.core.notifications import send_email_sync

    targets = [admin.email] if admin.email else []
    res = send_email_sync(
        targets,
        "[AMYPO Campus] Live Email Notification Test",
        "<div style='font-family:sans-serif;padding:16px;'><h3>AMYPO Campus Email Test</h3><p>Automated Resend HTTPS email delivery is working properly.</p></div>",
        "AMYPO Campus automated email delivery is working properly.",
    )
    return res


@router.post("/announcements", status_code=201)
def send_admin_campus_broadcast(
    body: AdminAnnouncementRequest,
    request: Request,
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_permission("operators:manage")),
) -> Dict[str, Any]:
    """Broadcast an overall campus message to students, faculty, or all users (in-app + auto email)."""
    from app.core.notifications import send_email_async
    from app.student_models import StudentNotification

    q = db.query(Operator).filter(Operator.is_active.is_(True))
    if body.audience == "students":
        q = q.filter(Operator.role == "student")
    elif body.audience == "faculty":
        q = q.filter(Operator.role == "faculty")
    else:
        q = q.filter(Operator.role.in_(["student", "faculty"]))

    targets = q.all()
    emails: List[str] = []
    for u in targets:
        db.add(
            StudentNotification(
                operator_id=u.id,
                title=f"[Campus Notice] {body.title.strip()}"[:160],
                message=body.message.strip(),
                category="system",
                is_read=False,
            )
        )
        if u.email:
            emails.append(u.email)

    append_security_event(
        event_type="admin_campus_broadcast",
        severity="info",
        source="admin_directory",
        description=f"Admin '{admin.username}' broadcast '{body.title.strip()}' to {len(targets)} {body.audience} user(s).",
        db=db,
        operator_id=admin.username,
        request_id=request.headers.get("X-Request-ID"),
    )
    db.commit()

    if body.send_email and emails:
        html = (
            f"<div style='font-family:sans-serif;max-width:560px;padding:16px;border:1px solid #ddd;border-radius:10px;'>"
            f"<p style='font-size:11px;text-transform:uppercase;color:#B4690E;font-weight:700;margin:0 0 6px;'>AMYPO Campus · Official Notice</p>"
            f"<h2 style='color:#122620;margin:0 0 8px;'>{body.title.strip()}</h2>"
            f"<p style='font-size:14px;color:#3E524C;line-height:1.55;'>{body.message.strip()}</p>"
            f"<p style='font-size:12px;color:#6B7B75;margin-top:14px;'>Issued by Campus Administration ({admin.full_name or admin.username})</p>"
            f"</div>"
        )
        send_email_async(emails, f"[AMYPO Campus Notice] {body.title.strip()}", html, body.message.strip())

    return {
        "status": "broadcast_sent",
        "audience": body.audience,
        "notified_users": len(targets),
        "emailed_recipients": len(emails) if body.send_email else 0,
    }
