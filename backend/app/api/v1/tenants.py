"""Multi-College SaaS Tenant Management, DPDP/GDPR Privacy & AI Feedback Flywheel API."""
import json
import re
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.audit_chain import append_security_event
from app.core.auth import (
    get_current_operator,
    require_permission,
    require_roles,
    verify_password,
)
from app.core.database import get_db
from app.models import (
    ActionLog,
    Agent,
    Operator,
    QAFeedback,
    RefreshSession,
    Tenant,
)
from app.qa.semantic_cache import qa_semantic_cache

router = APIRouter(tags=["Multi-College SaaS, Privacy & AI Feedback"])

DEFAULT_TENANT_ID = "amypo-default"
_VALID_PLANS = {"starter", "pro", "enterprise"}


class TenantCreateRequest(BaseModel):
    name: str = Field(..., min_length=3, max_length=160)
    slug: str = Field(..., min_length=3, max_length=64)
    domain: Optional[str] = Field(default=None, max_length=120)
    plan: str = Field(default="pro")
    max_students: int = Field(default=1000, ge=10, le=200000)


class TenantUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=3, max_length=160)
    domain: Optional[str] = Field(default=None, max_length=120)
    plan: Optional[str] = None
    max_students: Optional[int] = Field(default=None, ge=10, le=200000)
    is_active: Optional[bool] = None


class QAFeedbackRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=1000)
    answer_snippet: str = Field(..., min_length=1, max_length=2000)
    rating: str = Field(..., pattern="^(up|down)$")
    intent: Optional[str] = Field(default=None, max_length=60)
    confidence: Optional[float] = None
    comment: Optional[str] = Field(default=None, max_length=500)


class AccountDeleteRequest(BaseModel):
    password: str = Field(..., min_length=1)
    confirmation: str = Field(..., description="Must equal 'DELETE'")


def _slugify(raw: str) -> str:
    slug = re.sub(r"[^a-z0-9-]+", "-", raw.strip().lower()).strip("-")
    if len(slug) < 3:
        raise HTTPException(status_code=422, detail="College slug must contain at least 3 alphanumeric characters.")
    return slug[:64]


def _tenant_metrics(db: Session, tenant: Tenant) -> dict:
    student_count = (
        db.query(func.count(Operator.id))
        .filter(Operator.tenant_id == tenant.id, Operator.role == "student", Operator.is_active == True)  # noqa: E712
        .scalar()
        or 0
    )
    faculty_count = (
        db.query(func.count(Operator.id))
        .filter(Operator.tenant_id == tenant.id, Operator.role == "faculty", Operator.is_active == True)  # noqa: E712
        .scalar()
        or 0
    )
    agent_count = (
        db.query(func.count(Agent.id))
        .filter(Agent.tenant_id == tenant.id, Agent.is_active == True)  # noqa: E712
        .scalar()
        or 0
    )
    query_count = (
        db.query(func.count(ActionLog.id))
        .filter(ActionLog.tenant_id == tenant.id, ActionLog.action == "query_database")
        .scalar()
        or 0
    )
    feedback_count = (
        db.query(func.count(QAFeedback.id))
        .filter(QAFeedback.tenant_id == tenant.id)
        .scalar()
        or 0
    )
    return {
        "id": tenant.id,
        "slug": tenant.slug,
        "name": tenant.name,
        "domain": tenant.domain,
        "plan": tenant.plan,
        "max_students": tenant.max_students,
        "is_active": tenant.is_active,
        "created_at": tenant.created_at.isoformat() if tenant.created_at else None,
        "usage": {
            "students": int(student_count),
            "faculty": int(faculty_count),
            "agents": int(agent_count),
            "qa_queries": int(query_count),
            "feedback_entries": int(feedback_count),
            "quota_pct": round((int(student_count) / max(1, tenant.max_students)) * 100.0, 1),
        },
    }


# ── Multi-College Tenants ─────────────────────────────────────────────────────
@router.get("/tenants/public", summary="List active colleges for registration selector")
def list_public_tenants(db: Session = Depends(get_db)):
    rows = db.query(Tenant).filter(Tenant.is_active == True).order_by(Tenant.name.asc()).all()  # noqa: E712
    return [
        {"id": t.id, "slug": t.slug, "name": t.name, "domain": t.domain}
        for t in rows
    ]


@router.get("/tenants/current", summary="Get caller's active college tenant, quota usage & cache stats")
def get_current_tenant(
    db: Session = Depends(get_db),
    current_operator: Operator = Depends(get_current_operator),
):
    tid = current_operator.tenant_id or DEFAULT_TENANT_ID
    tenant = db.query(Tenant).filter(Tenant.id == tid).first()
    if not tenant:
        tenant = db.query(Tenant).filter(Tenant.id == DEFAULT_TENANT_ID).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="Active tenant not found.")
    data = _tenant_metrics(db, tenant)
    data["semantic_cache"] = qa_semantic_cache.stats
    return data


@router.get("/tenants/", summary="Admin: List all onboarded colleges with live usage counts")
def list_all_tenants(
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_roles("admin")),
):
    rows = db.query(Tenant).order_by(Tenant.created_at.asc()).all()
    return {
        "total": len(rows),
        "semantic_cache": qa_semantic_cache.stats,
        "tenants": [_tenant_metrics(db, t) for t in rows],
    }


@router.post("/tenants/", status_code=201, summary="Admin: Onboard a new college tenant")
def create_tenant(
    body: TenantCreateRequest,
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_roles("admin")),
):
    slug = _slugify(body.slug)
    plan = body.plan.strip().lower()
    if plan not in _VALID_PLANS:
        raise HTTPException(status_code=422, detail=f"Plan must be one of {sorted(_VALID_PLANS)}.")
    if db.query(Tenant).filter((Tenant.id == slug) | (Tenant.slug == slug)).first():
        raise HTTPException(status_code=409, detail=f"A college with slug '{slug}' already exists.")

    tenant = Tenant(
        id=slug,
        slug=slug,
        name=body.name.strip(),
        domain=body.domain.strip().lower() if body.domain else None,
        plan=plan,
        max_students=body.max_students,
        is_active=True,
    )
    db.add(tenant)
    append_security_event(
        event_type="TENANT_CREATED",
        severity="info",
        source="tenants_api",
        description=f"Onboarded new college tenant '{tenant.name}' ({tenant.slug}, plan={plan}).",
        db=db,
        operator_id=admin.username,
        metadata_json={"tenant_id": tenant.id, "plan": plan, "max_students": body.max_students},
    )
    db.commit()
    db.refresh(tenant)
    return _tenant_metrics(db, tenant)


@router.patch("/tenants/{tenant_id}", summary="Admin: Update college plan, quota, or active status")
def update_tenant(
    tenant_id: str,
    body: TenantUpdateRequest,
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_roles("admin")),
):
    tenant = db.query(Tenant).filter(Tenant.id == tenant_id).first()
    if not tenant:
        raise HTTPException(status_code=404, detail="College tenant not found.")
    if body.name is not None:
        tenant.name = body.name.strip()
    if body.domain is not None:
        tenant.domain = body.domain.strip().lower() or None
    if body.plan is not None:
        plan = body.plan.strip().lower()
        if plan not in _VALID_PLANS:
            raise HTTPException(status_code=422, detail=f"Plan must be one of {sorted(_VALID_PLANS)}.")
        tenant.plan = plan
    if body.max_students is not None:
        tenant.max_students = body.max_students
    if body.is_active is not None:
        if tenant.id == DEFAULT_TENANT_ID and not body.is_active:
            raise HTTPException(status_code=400, detail="Default institutional tenant cannot be deactivated.")
        tenant.is_active = body.is_active
        if not body.is_active:
            qa_semantic_cache.invalidate_tenant(tenant.id)
    db.commit()
    db.refresh(tenant)
    return _tenant_metrics(db, tenant)


# ── DPDP / GDPR Self-Service Privacy ──────────────────────────────────────────
@router.get("/privacy/export-my-data", summary="DPDP/GDPR: Export all personal data owned by the signed-in user")
def export_my_data(
    db: Session = Depends(get_db),
    current_operator: Operator = Depends(get_current_operator),
):
    uid = current_operator.id
    export: dict = {
        "exported_at": datetime.utcnow().isoformat() + "Z",
        "account": {
            "id": uid,
            "tenant_id": current_operator.tenant_id or DEFAULT_TENANT_ID,
            "username": current_operator.username,
            "full_name": current_operator.full_name,
            "email": current_operator.email,
            "department": current_operator.department,
            "phone": current_operator.phone,
            "role": current_operator.role,
            "created_at": current_operator.created_at.isoformat() if current_operator.created_at else None,
        },
        "academic_records": [],
        "attendance_records": [],
        "skills": [],
        "mcq_history": [],
        "qa_queries": [],
        "qa_feedback": [],
    }
    try:
        from app.student_models import (
            AcademicRecord,
            AttendanceRecord,
            StudentMcqHistory,
            StudentProfile,
            StudentSkill,
        )
        sp = db.query(StudentProfile).filter(StudentProfile.operator_id == uid).first()
        if sp:
            export["student_profile"] = {
                "roll_number": sp.roll_number,
                "year": sp.year,
                "semester": sp.semester,
                "current_cgpa": sp.current_cgpa,
                "career_goal": sp.career_goal,
                "leetcode_username": sp.leetcode_username,
            }
        export["academic_records"] = [
            {
                "semester": r.semester,
                "subject_code": r.subject_code,
                "subject_name": r.subject_name,
                "internal_marks": r.internal_marks,
                "external_marks": r.external_marks,
                "grade_point": r.grade_point,
            }
            for r in db.query(AcademicRecord).filter(AcademicRecord.operator_id == uid).all()
        ]
        export["attendance_records"] = [
            {
                "semester": a.semester,
                "subject_name": a.subject_name,
                "classes_held": a.classes_held,
                "classes_attended": a.classes_attended,
            }
            for a in db.query(AttendanceRecord).filter(AttendanceRecord.operator_id == uid).all()
        ]
        export["skills"] = [
            {"skill_name": s.skill_name, "proficiency": s.proficiency}
            for s in db.query(StudentSkill).filter(StudentSkill.operator_id == uid).all()
        ]
        export["mcq_history"] = [
            {
                "skill": m.skill,
                "difficulty": m.difficulty,
                "is_correct": m.is_correct,
                "answered_at": m.answered_at.isoformat() if m.answered_at else None,
            }
            for m in db.query(StudentMcqHistory).filter(StudentMcqHistory.operator_id == uid).all()
        ]
    except Exception:
        pass

    export["qa_queries"] = [
        {
            "question": (q.parameters or {}).get("question", ""),
            "decision": q.decision,
            "risk_level": q.risk_level,
            "evaluated_at": q.evaluation_timestamp.isoformat() if q.evaluation_timestamp else None,
        }
        for q in db.query(ActionLog).filter(ActionLog.requested_by_operator_id == uid, ActionLog.action == "query_database").all()
    ]
    export["qa_feedback"] = [
        {
            "question": f.question,
            "rating": f.rating,
            "intent": f.intent,
            "comment": f.comment,
            "created_at": f.created_at.isoformat() if f.created_at else None,
        }
        for f in db.query(QAFeedback).filter(QAFeedback.operator_id == uid).all()
    ]
    return export


@router.post("/privacy/delete-my-account", summary="DPDP/GDPR: Password-verified self-service account erasure")
def delete_my_account(
    body: AccountDeleteRequest,
    db: Session = Depends(get_db),
    current_operator: Operator = Depends(get_current_operator),
):
    if current_operator.role == "admin":
        raise HTTPException(status_code=400, detail="Admin accounts cannot self-delete. Transfer ownership first.")
    if body.confirmation.strip().upper() != "DELETE":
        raise HTTPException(status_code=422, detail="Please type DELETE to confirm account erasure.")
    if not verify_password(body.password, current_operator.password_hash):
        raise HTTPException(status_code=403, detail="Current password is incorrect.")

    anon_tag = f"deleted-{current_operator.id[:8]}"
    old_username = current_operator.username
    current_operator.full_name = "Deleted User"
    current_operator.email = f"{anon_tag}@erased.local"
    current_operator.phone = None
    current_operator.is_active = False
    db.query(RefreshSession).filter(
        RefreshSession.operator_id == current_operator.id,
        RefreshSession.revoked_at.is_(None),
    ).update({"revoked_at": datetime.utcnow(), "replaced_by": "dpdp_erasure"})

    append_security_event(
        event_type="ACCOUNT_ERASED_DPDP",
        severity="medium",
        source="privacy_api",
        description=f"User '{old_username}' completed self-service DPDP/GDPR anonymization & deactivation.",
        db=db,
        operator_id=anon_tag,
    )
    db.commit()
    return {"status": "erased", "message": "Your personal identifiers have been anonymized and all sessions revoked."}


# ── Continuous AI Fine-Tuning Feedback Flywheel ───────────────────────────────
@router.post("/qa/feedback", status_code=201, summary="Record user thumbs-up/down rating for AI fine-tuning")
def submit_qa_feedback(
    body: QAFeedbackRequest,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    fb = QAFeedback(
        tenant_id=operator.tenant_id or DEFAULT_TENANT_ID,
        operator_id=operator.id,
        question=body.question.strip()[:1000],
        answer_snippet=body.answer_snippet.strip()[:2000],
        intent=(body.intent or "").strip()[:60] or None,
        confidence=f"{body.confidence:.4f}" if body.confidence is not None else None,
        rating=body.rating,
        comment=(body.comment or "").strip()[:500] or None,
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return {"status": "recorded", "id": fb.id, "rating": fb.rating}


@router.get("/qa/feedback/stats", summary="Admin/Faculty: View AI answer satisfaction & tuning priorities")
def get_qa_feedback_stats(
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_roles("admin", "faculty", "placement_officer", "security_analyst")),
):
    q = db.query(QAFeedback)
    if operator.role != "admin":
        q = q.filter(QAFeedback.tenant_id == (operator.tenant_id or DEFAULT_TENANT_ID))
    rows = q.order_by(QAFeedback.created_at.desc()).all()
    up = sum(1 for r in rows if r.rating == "up")
    down = sum(1 for r in rows if r.rating == "down")
    total = up + down

    by_intent: dict[str, dict[str, int]] = {}
    for r in rows:
        key = r.intent or "general"
        d = by_intent.setdefault(key, {"up": 0, "down": 0})
        d[r.rating] += 1

    return {
        "total": total,
        "thumbs_up": up,
        "thumbs_down": down,
        "satisfaction_pct": round((up / total) * 100.0, 1) if total else 0.0,
        "by_intent": [
            {"intent": k, "up": v["up"], "down": v["down"]}
            for k, v in sorted(by_intent.items(), key=lambda x: x[1]["down"], reverse=True)
        ],
        "recent": [
            {
                "id": r.id,
                "question": r.question,
                "rating": r.rating,
                "intent": r.intent,
                "comment": r.comment,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows[:15]
        ],
    }


@router.get("/qa/feedback/export-jsonl", summary="Admin: Export curated LoRA fine-tuning dataset (JSONL)")
def export_qa_feedback_jsonl(
    rating: Optional[str] = Query(default="up", pattern="^(up|down|all)$"),
    db: Session = Depends(get_db),
    admin: Operator = Depends(require_roles("admin")),
):
    q = db.query(QAFeedback)
    if rating in ("up", "down"):
        q = q.filter(QAFeedback.rating == rating)
    rows = q.order_by(QAFeedback.created_at.desc()).limit(5000).all()
    lines = [
        json.dumps(
            {
                "instruction": "Answer the campus question accurately using only verified institutional records.",
                "input": r.question,
                "output": r.answer_snippet,
                "intent": r.intent,
                "rating": r.rating,
                "tenant_id": r.tenant_id or DEFAULT_TENANT_ID,
            },
            ensure_ascii=False,
        )
        for r in rows
    ]
    return PlainTextResponse(
        content="\n".join(lines),
        media_type="application/x-ndjson",
        headers={"Content-Disposition": 'attachment; filename="amypo_qa_finetune.jsonl"'},
    )
