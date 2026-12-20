"""AURA Faculty-Specific LeetCode Coding Intelligence API.

Strictly scoped to assigned students via ``_assert_assigned(db, faculty.id, student_id)``.
Integrates with existing JWT auth, RBAC, PS3 audit chain, StudentGoal, and StudentNotification.
Never fabricates historical data, fake problem links, or placement guarantees.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.audit_chain import append_security_event
from app.core.database import get_db
from app.faculty_models import (
    FacultyStudentAssignment,
    LeetCodeRecommendation,
    LeetCodeSnapshot,
    LeetCodeTopicTarget,
    StudentGoal,
    StudentGoalMilestone,
)
from app.models import Operator
from app.qa.leetcode_service import (
    CANONICAL_DSA_TOPICS,
    extract_leetcode_username,
    fetch_leetcode_intelligence,
)
from app.student_models import StudentNotification, StudentProfile

router = APIRouter(prefix="/faculty", tags=["Faculty LeetCode Intelligence"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


# ── Local auth reuse (imports from faculty.py without circular deps) ─────────
from app.core.auth import get_current_operator


def _require_faculty(current: Operator = Depends(get_current_operator)) -> Operator:
    if current.role not in ("faculty", "admin"):
        raise HTTPException(status_code=403, detail="Faculty role required.")
    return current


def _require_assigned(db: Session, faculty_id: str, student_id: str) -> Operator:
    student = db.query(Operator).filter(Operator.id == student_id, Operator.role == "student").first()
    if not student:
        raise HTTPException(status_code=404, detail="Student account not found.")
    assigned = (
        db.query(FacultyStudentAssignment)
        .filter(
            FacultyStudentAssignment.faculty_id == faculty_id,
            FacultyStudentAssignment.student_id == student_id,
            FacultyStudentAssignment.is_active.is_(True),
        )
        .first()
    )
    if not assigned:
        raise HTTPException(
            status_code=403,
            detail="Access denied: this student is not actively assigned to your faculty account.",
        )
    return student


def _audit(db: Session, faculty: Operator, action: str, detail: str, metadata: Optional[Dict[str, Any]] = None) -> None:
    try:
        append_security_event(
            db,
            event_type=action,
            actor_id=faculty.id,
            actor_role=faculty.role,
            severity="info",
            summary=detail,
            details=metadata or {},
        )
    except Exception:
        pass


def _notify_student(db: Session, student_id: str, title: str, message: str) -> None:
    db.add(StudentNotification(
        operator_id=student_id,
        title=title[:160],
        message=message[:600],
        category="academic",
        is_read=False,
    ))


# ── Configurable Role-Based Coding Preparation Profiles ──────────────────────
ROLE_PROFILES: Dict[str, Dict[str, Any]] = {
    "sde": {
        "label": "Software Development Engineer (SDE)",
        "total_target": 150,
        "medium_target": 75,
        "hard_target": 15,
        "streak_target": 7,
        "topic_targets": {
            "Arrays": 20, "Strings": 15, "Hashing": 15, "Two Pointers": 10,
            "Sliding Window": 8, "Binary Search": 10, "Linked Lists": 10,
            "Stacks and Queues": 10, "Trees": 12, "Binary Search Trees": 6,
            "Heaps": 6, "Graphs": 10, "Backtracking": 6, "Greedy Algorithms": 8,
            "Dynamic Programming": 12, "Bit Manipulation": 5,
        },
    },
    "backend": {
        "label": "Backend Developer",
        "total_target": 120,
        "medium_target": 60,
        "hard_target": 10,
        "streak_target": 5,
        "topic_targets": {
            "Arrays": 18, "Strings": 12, "Hashing": 16, "Two Pointers": 8,
            "Sliding Window": 6, "Binary Search": 8, "Linked Lists": 8,
            "Stacks and Queues": 10, "Trees": 10, "Binary Search Trees": 5,
            "Heaps": 8, "Graphs": 10, "Greedy Algorithms": 6, "Dynamic Programming": 8,
        },
    },
    "frontend": {
        "label": "Frontend Developer",
        "total_target": 90,
        "medium_target": 40,
        "hard_target": 5,
        "streak_target": 5,
        "topic_targets": {
            "Arrays": 18, "Strings": 15, "Hashing": 12, "Two Pointers": 8,
            "Sliding Window": 6, "Binary Search": 6, "Stacks and Queues": 8,
            "Trees": 10, "Greedy Algorithms": 5, "Dynamic Programming": 5,
        },
    },
    "data_engineer": {
        "label": "Data Engineer",
        "total_target": 100,
        "medium_target": 45,
        "hard_target": 8,
        "streak_target": 5,
        "topic_targets": {
            "Arrays": 16, "Strings": 12, "Hashing": 15, "Sliding Window": 8,
            "Binary Search": 8, "Heaps": 8, "Trees": 8, "Graphs": 8,
            "Greedy Algorithms": 6, "Dynamic Programming": 6, "Bit Manipulation": 4,
        },
    },
    "ml_engineer": {
        "label": "Machine Learning Engineer",
        "total_target": 120,
        "medium_target": 55,
        "hard_target": 12,
        "streak_target": 5,
        "topic_targets": {
            "Arrays": 18, "Strings": 10, "Hashing": 12, "Binary Search": 8,
            "Heaps": 8, "Trees": 10, "Graphs": 10, "Backtracking": 6,
            "Greedy Algorithms": 8, "Dynamic Programming": 14, "Bit Manipulation": 5,
        },
    },
}


# ── Pydantic Request Schemas ─────────────────────────────────────────────────
class ManualSnapshotRequest(BaseModel):
    leetcode_username: Optional[str] = Field(default=None, max_length=64)
    total_solved: int = Field(..., ge=0, le=5000)
    easy_solved: int = Field(..., ge=0, le=3000)
    medium_solved: int = Field(..., ge=0, le=3000)
    hard_solved: int = Field(..., ge=0, le=2000)
    contest_rating: Optional[float] = Field(default=None, ge=0, le=4500)
    current_streak: int = Field(default=0, ge=0, le=3650)
    longest_streak: int = Field(default=0, ge=0, le=3650)
    topic_counts: Dict[str, int] = Field(default_factory=dict)
    notes: Optional[str] = Field(default=None, max_length=1000)


class TopicTargetCreate(BaseModel):
    topic_name: str = Field(..., min_length=2, max_length=80)
    target_count: int = Field(..., ge=1, le=500)
    difficulty_focus: str = Field(default="medium", pattern="^(easy|medium|hard|mixed)$")
    comment: Optional[str] = Field(default=None, max_length=1000)
    due_date: Optional[datetime] = None
    assign_as_goal: bool = True


class TopicTargetUpdate(BaseModel):
    target_count: Optional[int] = Field(default=None, ge=1, le=500)
    comment: Optional[str] = Field(default=None, max_length=1000)
    status: Optional[str] = Field(default=None, pattern="^(active|completed|dismissed)$")
    due_date: Optional[datetime] = None


class RecommendationAction(BaseModel):
    action: str = Field(..., pattern="^(accept|reject|complete|edit)$")
    suggested_target: Optional[int] = Field(default=None, ge=1, le=500)
    faculty_note: Optional[str] = Field(default=None, max_length=1000)
    assign_as_goal: bool = True
    due_date: Optional[datetime] = None


# ── Analytics Computation Helpers ────────────────────────────────────────────
def _build_skill_gaps(
    topic_counts: Dict[str, int],
    targets: List[LeetCodeTopicTarget],
) -> List[Dict[str, Any]]:
    active_by_topic = {t.topic_name: t for t in targets if t.status in ("active", "completed")}
    items = []
    for topic in CANONICAL_DSA_TOPICS:
        solved = int(topic_counts.get(topic, 0))
        tgt = active_by_topic.get(topic)
        target_val = tgt.target_count if tgt else None
        remaining = max(0, target_val - solved) if target_val is not None else None
        progress_pct = round(min(100.0, (solved / target_val) * 100.0), 1) if target_val else None

        if target_val is not None:
            gap_level = "on_track" if solved >= target_val else ("moderate" if solved >= target_val * 0.5 else "limited_practice")
        else:
            gap_level = "strong" if solved >= 15 else ("moderate" if solved >= 5 else "limited_practice")

        items.append({
            "topic_name": topic,
            "problems_solved": solved,
            "target_count": target_val,
            "remaining_target": remaining,
            "progress_pct": progress_pct,
            "gap_level": gap_level,
            "gap_label": (
                "Target Met" if gap_level == "on_track"
                else "Strong Practice" if gap_level == "strong"
                else "Moderate Practice" if gap_level == "moderate"
                else "Limited Recorded Practice"
            ),
            "target_id": tgt.id if tgt else None,
            "target_status": tgt.status if tgt else None,
            "difficulty_focus": tgt.difficulty_focus if tgt else None,
            "comment": tgt.comment if tgt else None,
            "due_date": tgt.due_date.isoformat() if tgt and tgt.due_date else None,
            "linked_goal_id": tgt.linked_goal_id if tgt else None,
        })
    return items


def _build_consistency(snapshot: Optional[LeetCodeSnapshot]) -> Dict[str, Any]:
    if not snapshot:
        return {
            "has_calendar_data": False,
            "current_streak": None,
            "longest_streak": None,
            "active_days": None,
            "daily_activity": [],
            "weekly_activity": [],
            "monthly_activity": [],
            "quiet_gaps": [],
            "insights": ["No synchronized LeetCode calendar data available yet."],
        }

    cal: Dict[str, int] = snapshot.calendar_json or {}
    day_counts: Dict[date, int] = defaultdict(int)
    for ts, cnt in cal.items():
        try:
            d = datetime.fromtimestamp(int(ts), tz=timezone.utc).date()
            day_counts[d] += int(cnt or 0)
        except Exception:
            continue

    has_calendar = len(day_counts) > 0
    today = date.today()
    # Last 180 days heatmap
    daily_activity = []
    if has_calendar:
        for i in range(179, -1, -1):
            d = today - timedelta(days=i)
            daily_activity.append({"date": d.isoformat(), "count": day_counts.get(d, 0)})

    # Weekly (last 8 weeks)
    weekly_activity = []
    if has_calendar:
        for w in range(7, -1, -1):
            w_end = today - timedelta(days=w * 7)
            w_start = w_end - timedelta(days=6)
            total = sum(
                day_counts.get(w_start + timedelta(days=k), 0)
                for k in range(7)
            )
            weekly_activity.append({"week": w_start.strftime("%b %d"), "submissions": total})

    # Monthly (last 6 months)
    monthly_buckets: Dict[str, int] = defaultdict(int)
    if has_calendar:
        for d, c in day_counts.items():
            if (today - d).days <= 185:
                key = d.strftime("%Y-%m")
                monthly_buckets[key] += c
    monthly_activity = [
        {"month": k, "submissions": monthly_buckets[k]}
        for k in sorted(monthly_buckets.keys())
    ]

    # Periods without recorded activity (>= 7 days gap inside active window)
    quiet_gaps: List[Dict[str, Any]] = []
    if has_calendar:
        sorted_days = sorted(d for d, c in day_counts.items() if c > 0 and (today - d).days <= 180)
        for i in range(1, len(sorted_days)):
            gap = (sorted_days[i] - sorted_days[i - 1]).days - 1
            if gap >= 7:
                quiet_gaps.append({
                    "from": (sorted_days[i - 1] + timedelta(days=1)).isoformat(),
                    "to": (sorted_days[i] - timedelta(days=1)).isoformat(),
                    "days": gap,
                })

    insights: List[str] = []
    if not has_calendar:
        insights.append("Daily submission calendar is not available for this snapshot (manual or incomplete source). Inactivity is not assumed.")
    else:
        if snapshot.current_streak >= 7:
            insights.append(f"Consistent practice pattern: active {snapshot.current_streak}-day recorded streak.")
        elif snapshot.current_streak == 0:
            insights.append("No recorded submission in the past 24–48 hours; verify whether the student is practicing offline or on another platform.")
        if quiet_gaps:
            longest_gap = max(quiet_gaps, key=lambda g: g["days"])
            insights.append(f"Longest recorded gap in the last 6 months was {longest_gap['days']} days ({longest_gap['from']} to {longest_gap['to']}).")
        if len(weekly_activity) >= 2:
            prev_w = weekly_activity[-2]["submissions"]
            curr_w = weekly_activity[-1]["submissions"]
            if curr_w > prev_w:
                insights.append(f"Recent activity increased from {prev_w} to {curr_w} recorded submissions week-over-week.")
            elif curr_w < prev_w and prev_w > 0:
                insights.append(f"Recorded submissions changed from {prev_w} to {curr_w} week-over-week.")

    return {
        "has_calendar_data": has_calendar,
        "current_streak": snapshot.current_streak,
        "longest_streak": snapshot.longest_streak,
        "active_days": snapshot.active_days,
        "daily_activity": daily_activity,
        "weekly_activity": weekly_activity,
        "monthly_activity": monthly_activity,
        "quiet_gaps": quiet_gaps[-5:],
        "insights": insights,
    }


def _build_difficulty_progression(snapshots: List[LeetCodeSnapshot]) -> Dict[str, Any]:
    if not snapshots:
        return {
            "easy_solved": 0, "medium_solved": 0, "hard_solved": 0, "total_solved": 0,
            "easy_pct": 0.0, "medium_pct": 0.0, "hard_pct": 0.0,
            "deltas": None,
            "timeline": [],
            "notes": ["No LeetCode snapshot recorded yet."],
        }
    latest = snapshots[-1]
    tot = max(1, latest.total_solved)
    easy_pct = round((latest.easy_solved / tot) * 100.0, 1) if latest.total_solved else 0.0
    med_pct = round((latest.medium_solved / tot) * 100.0, 1) if latest.total_solved else 0.0
    hard_pct = round((latest.hard_solved / tot) * 100.0, 1) if latest.total_solved else 0.0

    deltas = None
    if len(snapshots) >= 2:
        prev = snapshots[-2]
        deltas = {
            "total": latest.total_solved - prev.total_solved,
            "easy": latest.easy_solved - prev.easy_solved,
            "medium": latest.medium_solved - prev.medium_solved,
            "hard": latest.hard_solved - prev.hard_solved,
            "since": prev.synced_at.isoformat() if prev.synced_at else None,
        }

    notes = []
    if latest.total_solved > 0:
        if med_pct >= 45:
            notes.append(f"Strong Medium focus ({med_pct}% of solved problems).")
        elif easy_pct >= 70 and latest.total_solved >= 15:
            notes.append(f"Most recorded problems are Easy ({easy_pct}%); gradually adding Medium problems can broaden interview preparation.")
        if latest.hard_solved > 0:
            notes.append(f"Includes {latest.hard_solved} Hard problem(s). Higher Hard count reflects extra practice, not a sole predictor of interview performance.")
    else:
        notes.append("No solved problems recorded yet in the latest snapshot.")

    timeline = [
        {
            "date": s.synced_at.strftime("%Y-%m-%d") if s.synced_at else "",
            "synced_at": s.synced_at.isoformat() if s.synced_at else None,
            "total": s.total_solved,
            "easy": s.easy_solved,
            "medium": s.medium_solved,
            "hard": s.hard_solved,
            "source_type": s.source_type,
        }
        for s in snapshots
    ]
    return {
        "easy_solved": latest.easy_solved,
        "medium_solved": latest.medium_solved,
        "hard_solved": latest.hard_solved,
        "total_solved": latest.total_solved,
        "easy_pct": easy_pct,
        "medium_pct": med_pct,
        "hard_pct": hard_pct,
        "deltas": deltas,
        "timeline": timeline,
        "notes": notes,
    }


def _compute_readiness(
    snapshot: Optional[LeetCodeSnapshot],
    role_key: str,
) -> Dict[str, Any]:
    role = ROLE_PROFILES.get(role_key) or ROLE_PROFILES["sde"]
    topic_counts = (snapshot.topic_counts_json or {}) if snapshot else {}
    total = snapshot.total_solved if snapshot else 0
    medium = snapshot.medium_solved if snapshot else 0
    hard = snapshot.hard_solved if snapshot else 0
    streak = snapshot.current_streak if snapshot else 0

    strong_areas: List[str] = []
    improvement_areas: List[str] = []
    missing_areas: List[str] = []
    topic_checks: List[Dict[str, Any]] = []

    for topic, req in role["topic_targets"].items():
        cur = int(topic_counts.get(topic, 0))
        pct = round(min(100.0, (cur / req) * 100.0), 1)
        if cur >= req:
            strong_areas.append(topic)
            status = "met"
        elif cur >= max(1, int(req * 0.4)):
            improvement_areas.append(topic)
            status = "developing"
        else:
            missing_areas.append(topic)
            status = "needs_practice"
        topic_checks.append({"topic": topic, "current": cur, "target": req, "progress_pct": pct, "status": status})

    topic_score = (sum(c["progress_pct"] for c in topic_checks) / max(1, len(topic_checks)))
    volume_score = min(100.0, (total / max(1, role["total_target"])) * 100.0)
    med_score = min(100.0, (medium / max(1, role["medium_target"])) * 100.0)
    overall_pct = round(topic_score * 0.55 + volume_score * 0.25 + med_score * 0.20, 1)

    if not snapshot:
        prep_status = "No Data Available"
    elif overall_pct >= 80:
        prep_status = "Well Prepared (Coding Practice)"
    elif overall_pct >= 50:
        prep_status = "Developing Readiness"
    else:
        prep_status = "Early Preparation Stage"

    next_steps = []
    if missing_areas:
        next_steps.append(f"Prioritize foundational practice in: {', '.join(missing_areas[:3])}.")
    if medium < role["medium_target"]:
        next_steps.append(f"Practice {role['medium_target'] - medium} additional Medium problem(s) toward the {role['label']} benchmark.")
    if streak < role["streak_target"] and snapshot:
        next_steps.append(f"Build a steady rhythm aiming for a {role['streak_target']}-day coding streak.")
    if not next_steps and snapshot:
        next_steps.append("Maintain consistency with timed mock interviews and revision of weak patterns.")

    return {
        "role_key": role_key if role_key in ROLE_PROFILES else "sde",
        "role_label": role["label"],
        "available_roles": [{"key": k, "label": v["label"]} for k, v in ROLE_PROFILES.items()],
        "assessment_label": "Coding-Preparation Assessment (Not a complete placement prediction or guarantee)",
        "preparation_status": prep_status,
        "overall_pct": overall_pct,
        "benchmarks": {
            "total": {"current": total, "target": role["total_target"]},
            "medium": {"current": medium, "target": role["medium_target"]},
            "hard": {"current": hard, "target": role["hard_target"]},
            "streak": {"current": streak, "target": role["streak_target"]},
        },
        "topic_checks": topic_checks,
        "strong_areas": strong_areas,
        "improvement_areas": improvement_areas,
        "missing_areas": missing_areas,
        "next_steps": next_steps,
    }


def _sync_recommendations(
    db: Session,
    student_id: str,
    faculty_id: str,
    snapshot: Optional[LeetCodeSnapshot],
    role_key: str = "sde",
) -> List[LeetCodeRecommendation]:
    existing = (
        db.query(LeetCodeRecommendation)
        .filter(LeetCodeRecommendation.student_id == student_id)
        .order_by(LeetCodeRecommendation.created_at.desc())
        .all()
    )
    if not snapshot:
        return existing

    existing_topics = {r.topic_name for r in existing if r.status in ("pending", "accepted")}
    topic_counts = snapshot.topic_counts_json or {}
    role = ROLE_PROFILES.get(role_key) or ROLE_PROFILES["sde"]

    # Generate explainable recommendations for topics with limited recorded practice
    candidates = []
    for topic, req in role["topic_targets"].items():
        cur = int(topic_counts.get(topic, 0))
        if cur < req and topic not in existing_topics:
            ratio = cur / max(1, req)
            priority = "high" if ratio < 0.25 else ("medium" if ratio < 0.6 else "low")
            suggested_target = min(req, max(cur + 5, 10))
            diff = "easy" if cur < 3 else ("medium" if cur < req else "hard")
            candidates.append((ratio, topic, cur, suggested_target, diff, priority, req))

    candidates.sort(key=lambda x: x[0])
    created = 0
    for _, topic, cur, sug_t, diff, prio, req in candidates[:5]:
        reason = (
            f"Recorded {cur} solved problem(s) in {topic} compared to the {role['label']} "
            f"preparation target of {req}. Adding focused {diff} practice strengthens coverage."
        )
        rec = LeetCodeRecommendation(
            student_id=student_id,
            faculty_id=faculty_id,
            topic_name=topic,
            reason=reason,
            current_count=cur,
            suggested_target=sug_t,
            suggested_difficulty=diff,
            priority=prio,
            status="pending",
        )
        db.add(rec)
        created += 1

    if created:
        db.commit()
        existing = (
            db.query(LeetCodeRecommendation)
            .filter(LeetCodeRecommendation.student_id == student_id)
            .order_by(LeetCodeRecommendation.created_at.desc())
            .all()
        )
    return existing


def _serialize_recommendation(r: LeetCodeRecommendation, topic_counts: Dict[str, int]) -> Dict[str, Any]:
    return {
        "id": r.id,
        "topic_name": r.topic_name,
        "reason": r.reason,
        "current_count": int(topic_counts.get(r.topic_name, r.current_count)),
        "suggested_target": r.suggested_target,
        "suggested_difficulty": r.suggested_difficulty,
        "priority": r.priority,
        "status": r.status,
        "faculty_note": r.faculty_note,
        "linked_goal_id": r.linked_goal_id,
        "updated_at": r.updated_at.isoformat() if r.updated_at else None,
    }


def _create_linked_goal(
    db: Session,
    student_id: str,
    topic_name: str,
    target_count: int,
    difficulty: str,
    comment: Optional[str],
    due_date: Optional[datetime],
) -> StudentGoal:
    goal = StudentGoal(
        student_id=student_id,
        title=f"LeetCode DSA Practice: {topic_name} ({target_count} problems)",
        description=(comment or f"Complete {target_count} {difficulty}-level problems in {topic_name} and submit your LeetCode progress evidence.").strip(),
        category="skill",
        target_date=due_date,
        target_value=f"{target_count} problems",
        status="in_progress",
        progress_pct=0.0,
    )
    db.add(goal)
    db.flush()
    half = max(1, target_count // 2)
    db.add(StudentGoalMilestone(goal_id=goal.id, title=f"Reach {half} solved problems in {topic_name}", is_completed=False))
    db.add(StudentGoalMilestone(goal_id=goal.id, title=f"Reach {target_count} solved problems & submit evidence", is_completed=False))
    _notify_student(
        db,
        student_id,
        f"New DSA Target: {topic_name}",
        f"Your faculty mentor set a target of {target_count} {topic_name} problem(s). Check Mentorship & Goals to track progress.",
    )
    return goal


# ── API Endpoints ────────────────────────────────────────────────────────────
@router.get("/students/{student_id}/leetcode", summary="Get full LeetCode Coding Intelligence for an assigned student")
def get_student_leetcode_intelligence(
    student_id: str,
    role: str = Query(default="sde"),
    faculty: Operator = Depends(_require_faculty),
    db: Session = Depends(get_db),
):
    student = _require_assigned(db, faculty.id, student_id)
    profile = db.query(StudentProfile).filter(StudentProfile.operator_id == student.id).first()
    lc_username = profile.leetcode_username if profile else None

    snapshots = (
        db.query(LeetCodeSnapshot)
        .filter(LeetCodeSnapshot.student_id == student.id)
        .order_by(LeetCodeSnapshot.synced_at.asc())
        .all()
    )
    latest = snapshots[-1] if snapshots else None

    targets = (
        db.query(LeetCodeTopicTarget)
        .filter(LeetCodeTopicTarget.student_id == student.id)
        .order_by(LeetCodeTopicTarget.updated_at.desc())
        .all()
    )

    topic_counts = (latest.topic_counts_json or {}) if latest else {}
    skill_gaps = _build_skill_gaps(topic_counts, targets)
    recs = _sync_recommendations(db, student.id, faculty.id, latest, role)
    limited_topics_count = sum(1 for t in skill_gaps if t["gap_level"] == "limited_practice")

    return {
        "student": {
            "id": student.id,
            "username": student.username,
            "full_name": student.full_name or student.username,
            "department": student.department,
            "roll_number": profile.roll_number if profile else None,
            "year": profile.year if profile else None,
            "semester": profile.semester if profile else None,
            "career_goal": profile.career_goal if profile else None,
        },
        "profile": {
            "connected": bool(lc_username or latest),
            "leetcode_username": lc_username or (latest.leetcode_username if latest else None),
            "profile_url": f"https://leetcode.com/u/{lc_username or latest.leetcode_username}/" if (lc_username or latest) else None,
            "source_type": latest.source_type if latest else "unavailable",
            "last_synced_at": latest.synced_at.isoformat() if latest and latest.synced_at else None,
            "snapshot_count": len(snapshots),
        },
        "overview": {
            "total_solved": latest.total_solved if latest else 0,
            "easy_solved": latest.easy_solved if latest else 0,
            "medium_solved": latest.medium_solved if latest else 0,
            "hard_solved": latest.hard_solved if latest else 0,
            "acceptance_rate": latest.acceptance_rate if latest else None,
            "ranking": latest.ranking if latest else None,
            "contest_rating": latest.contest_rating if latest else None,
            "contest_global_ranking": latest.contest_global_ranking if latest else None,
            "attended_contests": latest.attended_contests if latest else 0,
            "top_percentage": latest.top_percentage if latest else None,
            "current_streak": latest.current_streak if latest else 0,
            "longest_streak": latest.longest_streak if latest else 0,
            "active_days": latest.active_days if latest else 0,
            "limited_topics_count": limited_topics_count,
            "badges": (latest.badges_json or []) if latest else [],
            "recent_submissions": (latest.recent_submissions_json or []) if latest else [],
        },
        "skill_gaps": skill_gaps,
        "consistency": _build_consistency(latest),
        "difficulty_progression": _build_difficulty_progression(snapshots),
        "contest_history": (latest.contest_history_json or []) if latest else [],
        "placement_readiness": _compute_readiness(latest, role),
        "recommendations": [_serialize_recommendation(r, topic_counts) for r in recs],
        "targets": [
            {
                "id": t.id,
                "topic_name": t.topic_name,
                "target_count": t.target_count,
                "current_count": int(topic_counts.get(t.topic_name, 0)),
                "difficulty_focus": t.difficulty_focus,
                "comment": t.comment,
                "status": t.status,
                "due_date": t.due_date.isoformat() if t.due_date else None,
                "linked_goal_id": t.linked_goal_id,
            }
            for t in targets
        ],
    }


@router.post("/students/{student_id}/leetcode/sync", summary="Synchronize live LeetCode data for an assigned student")
def sync_student_leetcode(
    student_id: str,
    faculty: Operator = Depends(_require_faculty),
    db: Session = Depends(get_db),
):
    student = _require_assigned(db, faculty.id, student_id)
    profile = db.query(StudentProfile).filter(StudentProfile.operator_id == student.id).first()
    if not profile or not profile.leetcode_username:
        raise HTTPException(
            status_code=400,
            detail="Student has not linked a LeetCode username yet. Use manual snapshot submission if needed.",
        )

    fetched = fetch_leetcode_intelligence(profile.leetcode_username, force_refresh=True)
    if not fetched.get("found"):
        raise HTTPException(
            status_code=502,
            detail=fetched.get("error", "Unable to fetch live LeetCode data right now."),
        )

    snap = LeetCodeSnapshot(
        student_id=student.id,
        leetcode_username=fetched["username"],
        source_type="live_sync",
        total_solved=fetched["total_solved"],
        easy_solved=fetched["easy_solved"],
        medium_solved=fetched["medium_solved"],
        hard_solved=fetched["hard_solved"],
        acceptance_rate=fetched.get("acceptance_rate"),
        ranking=fetched.get("ranking"),
        contest_rating=fetched.get("contest_rating"),
        contest_global_ranking=fetched.get("contest_global_ranking"),
        attended_contests=fetched.get("attended_contests") or 0,
        top_percentage=fetched.get("top_percentage"),
        current_streak=fetched.get("current_streak") or 0,
        longest_streak=fetched.get("longest_streak") or 0,
        active_days=fetched.get("active_days") or 0,
        topic_counts_json=fetched.get("topic_counts") or {},
        calendar_json=fetched.get("submission_calendar") or {},
        contest_history_json=fetched.get("contest_history") or [],
        recent_submissions_json=fetched.get("recent_submissions") or [],
        badges_json=fetched.get("badges") or [],
    )
    db.add(snap)
    db.commit()
    db.refresh(snap)
    _audit(
        db,
        faculty,
        "LEETCODE_SYNC",
        f"Synced live LeetCode snapshot for {student.username} (@{fetched['username']})",
        metadata={"student_id": student.id, "total_solved": snap.total_solved},
    )
    return {"synced": True, "snapshot_id": snap.id, "source_type": "live_sync", "total_solved": snap.total_solved, "synced_at": snap.synced_at.isoformat()}


@router.post("/students/{student_id}/leetcode/manual-snapshot", status_code=201, summary="Record student-submitted LeetCode stats when live sync is unavailable")
def record_manual_leetcode_snapshot(
    student_id: str,
    body: ManualSnapshotRequest,
    faculty: Operator = Depends(_require_faculty),
    db: Session = Depends(get_db),
):
    student = _require_assigned(db, faculty.id, student_id)
    profile = db.query(StudentProfile).filter(StudentProfile.operator_id == student.id).first()
    raw_handle = body.leetcode_username or (profile.leetcode_username if profile else None) or student.username
    username = extract_leetcode_username(raw_handle) or student.username

    clean_topics = {
        t: max(0, int(body.topic_counts.get(t, 0)))
        for t in CANONICAL_DSA_TOPICS
    }

    snap = LeetCodeSnapshot(
        student_id=student.id,
        leetcode_username=username,
        source_type="manual_submission",
        total_solved=body.total_solved,
        easy_solved=body.easy_solved,
        medium_solved=body.medium_solved,
        hard_solved=body.hard_solved,
        contest_rating=body.contest_rating,
        current_streak=body.current_streak,
        longest_streak=max(body.longest_streak, body.current_streak),
        active_days=0,
        topic_counts_json=clean_topics,
        calendar_json={},
        contest_history_json=[],
        recent_submissions_json=[],
        badges_json=[],
        notes=(body.notes or "").strip() or None,
    )
    db.add(snap)
    db.commit()
    db.refresh(snap)
    _audit(
        db,
        faculty,
        "LEETCODE_MANUAL_SNAPSHOT",
        f"Recorded student-submitted LeetCode stats for {student.username}",
        metadata={"student_id": student.id, "total_solved": snap.total_solved},
    )
    return {"id": snap.id, "source_type": "manual_submission", "synced_at": snap.synced_at.isoformat()}


@router.get("/students/{student_id}/leetcode/timeline", summary="Get filtered coding growth timeline & comparisons")
def get_student_leetcode_timeline(
    student_id: str,
    range_key: str = Query(default="30d", alias="range", pattern="^(7d|30d|90d|180d|365d|custom)$"),
    start: Optional[str] = Query(default=None),
    end: Optional[str] = Query(default=None),
    faculty: Operator = Depends(_require_faculty),
    db: Session = Depends(get_db),
):
    student = _require_assigned(db, faculty.id, student_id)
    now = _utcnow()
    end_dt = now
    if range_key == "7d":
        start_dt = now - timedelta(days=7)
    elif range_key == "30d":
        start_dt = now - timedelta(days=30)
    elif range_key == "90d":
        start_dt = now - timedelta(days=90)
    elif range_key == "180d":
        start_dt = now - timedelta(days=180)
    elif range_key == "365d":
        start_dt = now - timedelta(days=365)
    else:
        try:
            start_dt = datetime.fromisoformat(start).replace(tzinfo=timezone.utc) if start else (now - timedelta(days=30))
            end_dt = datetime.fromisoformat(end).replace(tzinfo=timezone.utc) if end else now
        except Exception:
            start_dt = now - timedelta(days=30)

    all_snaps = (
        db.query(LeetCodeSnapshot)
        .filter(LeetCodeSnapshot.student_id == student.id)
        .order_by(LeetCodeSnapshot.synced_at.asc())
        .all()
    )
    in_range = [
        s for s in all_snaps
        if s.synced_at and start_dt <= _ensure_utc(s.synced_at) <= end_dt
    ]

    latest = all_snaps[-1] if all_snaps else None
    earliest_in_range = in_range[0] if len(in_range) >= 2 else (all_snaps[0] if len(all_snaps) >= 2 else None)

    comparison = None
    if latest and earliest_in_range and latest.id != earliest_in_range.id:
        comparison = {
            "baseline_date": earliest_in_range.synced_at.isoformat() if earliest_in_range.synced_at else None,
            "current_date": latest.synced_at.isoformat() if latest.synced_at else None,
            "total_delta": latest.total_solved - earliest_in_range.total_solved,
            "easy_delta": latest.easy_solved - earliest_in_range.easy_solved,
            "medium_delta": latest.medium_solved - earliest_in_range.medium_solved,
            "hard_delta": latest.hard_solved - earliest_in_range.hard_solved,
        }

    # Daily submissions from real submissionCalendar inside range
    daily_submissions = []
    if latest and latest.calendar_json:
        s_day = start_dt.date()
        e_day = end_dt.date()
        bucket: Dict[date, int] = defaultdict(int)
        for ts, cnt in latest.calendar_json.items():
            try:
                d = datetime.fromtimestamp(int(ts), tz=timezone.utc).date()
                if s_day <= d <= e_day:
                    bucket[d] += int(cnt or 0)
            except Exception:
                continue
        for k in sorted(bucket.keys()):
            daily_submissions.append({"date": k.isoformat(), "submissions": bucket[k]})

    return {
        "range": range_key,
        "start": start_dt.isoformat(),
        "end": end_dt.isoformat(),
        "snapshot_count": len(in_range),
        "snapshots": [
            {
                "id": s.id,
                "date": s.synced_at.strftime("%Y-%m-%d") if s.synced_at else "",
                "synced_at": s.synced_at.isoformat() if s.synced_at else None,
                "total": s.total_solved,
                "easy": s.easy_solved,
                "medium": s.medium_solved,
                "hard": s.hard_solved,
                "streak": s.current_streak,
                "contest_rating": s.contest_rating,
                "source_type": s.source_type,
            }
            for s in in_range
        ],
        "daily_submissions": daily_submissions,
        "comparison": comparison,
        "note": (
            "Historical Easy/Medium/Hard totals reflect only actual recorded snapshots — no past values are fabricated."
            if len(in_range) < 2 else None
        ),
    }


@router.get("/students/{student_id}/leetcode/readiness", summary="Get role-based coding-preparation assessment")
def get_student_leetcode_readiness(
    student_id: str,
    role: str = Query(default="sde"),
    faculty: Operator = Depends(_require_faculty),
    db: Session = Depends(get_db),
):
    student = _require_assigned(db, faculty.id, student_id)
    latest = (
        db.query(LeetCodeSnapshot)
        .filter(LeetCodeSnapshot.student_id == student.id)
        .order_by(LeetCodeSnapshot.synced_at.desc())
        .first()
    )
    return _compute_readiness(latest, role)


@router.post("/students/{student_id}/leetcode/targets", status_code=201, summary="Assign a DSA topic target & optionally create a StudentGoal")
def create_topic_target(
    student_id: str,
    body: TopicTargetCreate,
    faculty: Operator = Depends(_require_faculty),
    db: Session = Depends(get_db),
):
    student = _require_assigned(db, faculty.id, student_id)
    latest = (
        db.query(LeetCodeSnapshot)
        .filter(LeetCodeSnapshot.student_id == student.id)
        .order_by(LeetCodeSnapshot.synced_at.desc())
        .first()
    )
    baseline = int(((latest.topic_counts_json or {}) if latest else {}).get(body.topic_name, 0))

    linked_goal_id = None
    if body.assign_as_goal:
        goal = _create_linked_goal(
            db,
            student.id,
            body.topic_name,
            body.target_count,
            body.difficulty_focus,
            body.comment,
            body.due_date,
        )
        linked_goal_id = goal.id

    target = LeetCodeTopicTarget(
        student_id=student.id,
        faculty_id=faculty.id,
        topic_name=body.topic_name.strip(),
        target_count=body.target_count,
        baseline_count=baseline,
        difficulty_focus=body.difficulty_focus,
        comment=(body.comment or "").strip() or None,
        due_date=body.due_date,
        linked_goal_id=linked_goal_id,
        status="active",
    )
    db.add(target)
    db.commit()
    db.refresh(target)
    _audit(
        db,
        faculty,
        "LEETCODE_TARGET_ASSIGNED",
        f"Assigned {body.topic_name} target ({body.target_count}) to {student.username}",
        metadata={"student_id": student.id, "linked_goal_id": linked_goal_id},
    )
    return {"id": target.id, "linked_goal_id": linked_goal_id, "status": target.status}


@router.patch("/students/{student_id}/leetcode/targets/{target_id}", summary="Update a DSA topic target")
def update_topic_target(
    student_id: str,
    target_id: str,
    body: TopicTargetUpdate,
    faculty: Operator = Depends(_require_faculty),
    db: Session = Depends(get_db),
):
    _require_assigned(db, faculty.id, student_id)
    target = (
        db.query(LeetCodeTopicTarget)
        .filter(LeetCodeTopicTarget.id == target_id, LeetCodeTopicTarget.student_id == student_id)
        .first()
    )
    if not target:
        raise HTTPException(status_code=404, detail="Topic target not found.")
    if body.target_count is not None:
        target.target_count = body.target_count
    if body.comment is not None:
        target.comment = body.comment.strip() or None
    if body.status is not None:
        target.status = body.status
    if body.due_date is not None:
        target.due_date = body.due_date
    target.updated_at = _utcnow()
    db.commit()
    return {"id": target.id, "status": target.status, "target_count": target.target_count}


@router.post("/students/{student_id}/leetcode/recommendations/{rec_id}/action", summary="Accept, edit, assign as goal, complete, or reject a DSA recommendation")
def act_on_recommendation(
    student_id: str,
    rec_id: str,
    body: RecommendationAction,
    faculty: Operator = Depends(_require_faculty),
    db: Session = Depends(get_db),
):
    student = _require_assigned(db, faculty.id, student_id)
    rec = (
        db.query(LeetCodeRecommendation)
        .filter(LeetCodeRecommendation.id == rec_id, LeetCodeRecommendation.student_id == student.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Recommendation not found.")

    if body.suggested_target is not None:
        rec.suggested_target = body.suggested_target
    if body.faculty_note is not None:
        rec.faculty_note = body.faculty_note.strip() or None

    if body.action == "accept":
        rec.status = "accepted"
        if body.assign_as_goal and not rec.linked_goal_id:
            goal = _create_linked_goal(
                db,
                student.id,
                rec.topic_name,
                rec.suggested_target,
                rec.suggested_difficulty,
                rec.faculty_note or rec.reason,
                body.due_date,
            )
            rec.linked_goal_id = goal.id
            db.add(LeetCodeTopicTarget(
                student_id=student.id,
                faculty_id=faculty.id,
                topic_name=rec.topic_name,
                target_count=rec.suggested_target,
                baseline_count=rec.current_count,
                difficulty_focus=rec.suggested_difficulty,
                comment=rec.faculty_note or rec.reason,
                due_date=body.due_date,
                linked_goal_id=goal.id,
                status="active",
            ))
    elif body.action == "reject":
        rec.status = "rejected"
    elif body.action == "complete":
        rec.status = "completed"
    rec.updated_at = _utcnow()
    db.commit()
    _audit(
        db,
        faculty,
        f"LEETCODE_REC_{body.action.upper()}",
        f"{body.action.title()}ed {rec.topic_name} recommendation for {student.username}",
        metadata={"student_id": student.id, "rec_id": rec.id},
    )
    return {"id": rec.id, "status": rec.status, "linked_goal_id": rec.linked_goal_id}
