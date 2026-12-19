"""
aura.qa.live_sync
=================
Single-Source-of-Truth Real-Time Synchronization Engine.

Whenever a real authenticated student updates their:
  - Profile (name, department, year, CGPA, LeetCode ID)
  - Skills (add/update/delete)
  - Academic records or attendance
  - Resume (parsed extracted skills)

This module immediately:
  1. Upserts their real live snapshot into `qa_students` (preserving any linked `qa_student_id`
     or assigning `LIVE-<8chars>` deterministically).
  2. Invalidates all `placement:*` and `qa:*` TTL caches so Placement Match,
     Company Recommendations, AnalyticsAgent, PlannerAgent, and dashboards
     reflect the real updated data IMMEDIATELY across every screen.
"""

from __future__ import annotations

import json
import logging
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.cache import app_cache
from app.models import Operator
from app.qa.models import Student as QAStudent

logger = logging.getLogger("aura.qa.live_sync")


def invalidate_placement_caches() -> None:
    """Clear every cached placement/QA snapshot so next read reflects real live DB state."""
    try:
        app_cache.invalidate("placement:")
        app_cache.invalidate("qa:")
        app_cache.invalidate("directory:")
    except Exception:
        pass


def _deterministic_live_id(operator_id: str) -> str:
    clean = (operator_id or "").replace("-", "").upper()[:6]
    return f"LIVE-{clean}"


def sync_real_student_to_qa(db: Session, operator_id: str, *, commit: bool = True) -> Optional[str]:
    """
    Sync one real student account into `qa_students` and invalidate all caches.
    Returns the synced `qa_student_id`, or None if operator is not a student.
    """
    from app.student_models import (
        AcademicRecord,
        AttendanceRecord,
        StudentProfile,
        StudentResume,
        StudentSkill,
    )

    op = db.query(Operator).filter(Operator.id == operator_id).first()
    if not op or op.role != "student":
        return None

    profile = db.query(StudentProfile).filter(StudentProfile.operator_id == op.id).first()
    if not profile:
        profile = StudentProfile(operator_id=op.id)
        db.add(profile)
        db.flush()

    qa_id = profile.qa_student_id or _deterministic_live_id(op.id)
    if profile.qa_student_id != qa_id:
        profile.qa_student_id = qa_id

    # Gather real skills (manual + resume-extracted, deduplicated case-insensitively)
    seen_low: set[str] = set()
    skills: List[str] = []
    for sk in db.query(StudentSkill).filter(StudentSkill.operator_id == op.id).all():
        name = (sk.skill_name or "").strip()
        if name and name.lower() not in seen_low:
            seen_low.add(name.lower())
            skills.append(name)
    latest_resume = (
        db.query(StudentResume)
        .filter(StudentResume.operator_id == op.id)
        .order_by(StudentResume.uploaded_at.desc())
        .first()
    )
    if latest_resume and latest_resume.extracted_skills:
        for rs in latest_resume.extracted_skills:
            name = (rs or "").strip()
            if name and name.lower() not in seen_low:
                seen_low.add(name.lower())
                skills.append(name)

    # Compute live GPA (profile.current_cgpa takes priority, else credit-weighted academic records)
    gpa = float(profile.current_cgpa) if profile.current_cgpa is not None else 0.0
    if gpa <= 0:
        acad = db.query(AcademicRecord).filter(AcademicRecord.operator_id == op.id).all()
        tot_cred = sum(float(r.credits or 0) for r in acad if r.grade_point is not None)
        if tot_cred > 0:
            gpa = round(
                sum(float(r.grade_point) * float(r.credits) for r in acad if r.grade_point is not None) / tot_cred,
                2,
            )

    # Compute live attendance %
    att_rows = db.query(AttendanceRecord).filter(AttendanceRecord.operator_id == op.id).all()
    tot_held = sum(int(r.classes_held or 0) for r in att_rows)
    tot_att = sum(int(r.classes_attended or 0) for r in att_rows)
    att_pct = round((tot_att / tot_held) * 100.0, 1) if tot_held > 0 else 85.0

    # Derive coding rating cleanly (preserve existing rating if already set, else boost from skill breadth)
    existing = db.query(QAStudent).filter(QAStudent.id == qa_id).first()
    base_rating = existing.coding_rating if (existing and existing.coding_rating) else (1200 + min(600, len(skills) * 45))

    name = (op.full_name or op.username or qa_id).strip()
    dept = (op.department or "Computer Science").strip()
    year = int(profile.year or 3)

    if existing:
        existing.name = name
        existing.department = dept
        existing.year = year
        existing.gpa = round(gpa, 2)
        existing.attendance_pct = att_pct
        existing.skills = json.dumps(skills)
        existing.coding_rating = base_rating
    else:
        db.add(
            QAStudent(
                id=qa_id,
                name=name,
                department=dept,
                year=year,
                gpa=round(gpa, 2),
                attendance_pct=att_pct,
                skills=json.dumps(skills),
                coding_rating=base_rating,
            )
        )

    if commit:
        db.commit()
    invalidate_placement_caches()
    return qa_id


def sync_all_real_students(db: Session) -> Dict[str, Any]:
    """Sync every active real student account into `qa_students` and refresh caches."""
    student_ops = db.query(Operator).filter(Operator.role == "student", Operator.is_active == True).all()  # noqa: E712
    synced_ids: List[str] = []
    for op in student_ops:
        try:
            qid = sync_real_student_to_qa(db, op.id, commit=False)
            if qid:
                synced_ids.append(qid)
        except Exception as exc:
            logger.warning("Failed syncing student %s: %s", op.id, exc)
    db.commit()
    invalidate_placement_caches()
    return {
        "synced_count": len(synced_ids),
        "synced_ids": synced_ids,
    }
