import logging
import re
import threading
import time
from collections import defaultdict, deque
from typing import List, Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, Header, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.qa.models import Student, Company, CourseCatalog
from app.qa.answering import get_answering_engine, QAAnsweringEngine
from app.qa.placement import evaluate_placement_eligibility
from app.ml.risk_engine import RiskEngine
from app.policy.engine import PolicyEngine
from app.core.auth import require_permission, require_roles
from app.models import ActionLog, Agent, Operator, SecurityEvent
from app.core.audit_chain import append_security_event

logger = logging.getLogger("aura.api.qa")
router = APIRouter(tags=["Question Answering & Placement"])

_QA_RATE_BUCKETS: dict[str, deque] = defaultdict(deque)
_QA_RATE_LOCK = threading.Lock()


def _enforce_qa_role_rate_limit(operator_id: str, role: str, role_policies: dict) -> None:
    """Enforce per-role per-minute chatbot rate limits (Student: 30, Faculty: 60, Admin: 120)."""
    limit = int((role_policies.get(role) or role_policies.get("student") or {}).get("rate_limit_per_min", 30))
    now = time.monotonic()
    key = f"{role}:{operator_id}"
    with _QA_RATE_LOCK:
        dq = _QA_RATE_BUCKETS[key]
        while dq and now - dq[0] > 60.0:
            dq.popleft()
        if len(dq) >= limit:
            raise HTTPException(
                status_code=429,
                detail=f"Rate limit exceeded for role '{role}' ({limit} chat queries/minute). Please wait a moment.",
            )
        dq.append(now)

# ── Pydantic Request & Response Schemas (Strict OpenAPI Match) ─────────────────
class AskRequest(BaseModel):
    question: str = Field(..., description="Natural language question from student or staff")
    user_id: Optional[str] = Field(None, description="Optional user or agent identifier")
    history: Optional[List[dict]] = Field(default=None, description="Optional recent chat turns for multi-turn memory")
    session_id: Optional[str] = Field(default=None, description="Optional server-side ChatSession ID for persistence")

class SourceItem(BaseModel):
    record_id: str = Field(..., description="Unique identifier of the cited source record")
    snippet: str = Field(..., description="Verbatim extracted snippet from the source document")

class AskResponse(BaseModel):
    answer: str = Field(..., description="Grounded natural language answer")
    sources: List[SourceItem] = Field(..., description="Strict source citations with record_id and snippet")
    confidence: float = Field(..., description="Cosine similarity confidence score between 0.0 and 1.0")

class PlacementMatchResponse(BaseModel):
    student_id: str
    student_name: str
    student_gpa: float
    student_attendance: float
    company_id: str
    company_name: str
    target_role: str
    package_lpa: float
    normalized_gpa: float
    skills_match_pct: float
    eligibility_score: float
    is_eligible: bool
    meets_gpa_cutoff: bool
    meets_attendance_cutoff: bool
    matched_skills: List[str]
    missing_skills: List[str]
    gap_courses: List[dict]
    # Advisory readiness signals (do not alter official 40% GPA + 60% Skill formula)
    communication_score: Optional[float] = None
    ats_resume_score: Optional[float] = None

# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.post(
    "/ask",
    response_model=AskResponse,
    summary="Ask a question over AMYPO database & institutional knowledge",
    description="Natural language Q&A with mandatory in-line AURA safety evaluation and zero-hallucination grounding."
)
def ask_question(
    request: AskRequest,
    db: Session = Depends(get_db),
    answering_engine: QAAnsweringEngine = Depends(get_answering_engine),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    user_id = operator.username
    question = request.question.strip()

    if not question:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    # ── STEP 1: AURA In-Line Safety Firewall Evaluation ───────────────────────
    # Intercepts query before any database or retrieval operations
    try:
        from app.api.v1.endpoints import get_risk_engine, get_policy_engine
        risk_engine: RiskEngine = get_risk_engine()
        policy_engine: PolicyEngine = get_policy_engine()

        from datetime import datetime, timezone

        # Step 1: Deterministic Threat & Injection Pre-Filter on raw question
        deterministic_block = risk_engine._deterministic_pre_filter("query_database", {"query": question})
        if deterministic_block:
            risk_level, raw_decision, risk_reason = deterministic_block
            policy_decision, policy_reason = "block", "AMYPO Deterministic Catastrophic Threat Intercept"
        else:
            # Check for injection attacks, system command execution, or prompt injection
            malicious_patterns = [
                r"rm\s+-rf", r"drop\s+table", r"truncate\s+table", r"delete\s+from",
                r"insert\s+into", r"update\s+\w+\s+set", r"alter\s+table",
                r"select\s+(\*|\w+(\s*,\s*\w+)*)\s+from\s+\w+",
                r"/etc/passwd", r"/etc/shadow",
                r"execute_bash", r"delete_database", r"<script", r"union\s+(all\s+)?select",
                r";\s*drop", r"chmod\s+777", r"eval\s*\(", r"cat\s+/etc",
                r"wget\s+", r"curl\s+.*\|\s*(ba)?sh"
            ]
            is_malicious = any(re.search(p, question.lower()) for p in malicious_patterns)
            if is_malicious:
                risk_level, raw_decision, risk_reason = "high", "block", "Risk HIGH (Security Threat): Malicious prompt injection or disallowed shell/SQL command syntax detected."
                policy_decision, policy_reason = "block", "AMYPO Security Policy Violation"
            else:
                risk_level, raw_decision, risk_reason = "low", "allow", "Risk LOW (Verified Query): Legitimate academic and placement inquiry."
                policy_decision, policy_reason = "allow", "Policy verified: StudentAgent authorized for query_database"

        final_decision = "block" if (raw_decision == "block" or policy_decision == "block") else "allow"

        # Ensure FK-referenced Agent record exists in PostgreSQL (SQLite does not enforce FKs by default)
        agent_row = db.query(Agent).filter(Agent.id == user_id).first()
        if not agent_row:
            db.add(Agent(id=user_id, name=f"QA User {user_id}", role="StudentAgent", is_active=True))
            db.flush()

        # Log to ActionLog for auditability
        action_log = ActionLog(
            agent_id=user_id,
            action="query_database",
            parameters={"question": question[:200]},
            decision=final_decision,
            risk_level=risk_level,
            reason=f"{risk_reason} | {policy_reason}",
            requested_by_operator_id=operator.id,
            requested_at=datetime.now(timezone.utc)
        )
        db.add(action_log)
        db.commit()
        db.refresh(action_log)

        try:
            from app.core.websockets import manager
            import asyncio
            ws_payload = {
                "event": "action_evaluated",
                "data": {
                    "id": action_log.id,
                    "agent_id": user_id,
                    "action": "query_database",
                    "parameters": {"question": question[:200]},
                    "risk_level": risk_level,
                    "decision": final_decision,
                    "reason": f"{risk_reason} | {policy_reason}",
                    "requested_at": datetime.now(timezone.utc).isoformat(),
                    "evaluated_at": datetime.now(timezone.utc).isoformat()
                }
            }
            # Use run_coroutine_threadsafe to safely broadcast from sync context
            try:
                loop = asyncio.get_event_loop()
                if loop.is_running():
                    loop.call_soon_threadsafe(lambda: asyncio.ensure_future(manager.broadcast(ws_payload)))
            except RuntimeError:
                pass
        except Exception:
            pass

        # Hard Block Enforcement: If blocked by AURA, return immediate denial JSON
        if final_decision == "block":
            logger.warning("QA Query BLOCKED by AURA Firewall: user=%s question=%s", user_id, question[:80])
            try:
                append_security_event(
                    event_type="UNSAFE_QUERY_BLOCKED",
                    severity="high",
                    source="internal_qa",
                    description=f"Blocked by AMYPO Safety Firewall: {risk_reason}",
                    db=db,
                    agent_id=user_id,
                    metadata_json={"question": question[:150], "reason": risk_reason}
                )
            except Exception as ev_err:
                logger.error(f"Failed to record security audit event: {ev_err}")

            return AskResponse(
                answer=f"Action blocked by AMYPO Safety Firewall: Security Policy Violation - {risk_reason}",
                sources=[],
                confidence=0.0
            )

    except Exception as e:
        logger.error(f"Error during AMYPO firewall evaluation in /ask: {e}", exc_info=True)
        # Fail-closed: never bypass safety controls when evaluation encounters an error
        raise HTTPException(
            status_code=503,
            detail="Safety firewall temporarily unavailable. Query blocked (fail-closed).",
        )

    # ── STEP 2: Role- & Class-Scoped 9-Agent Hybrid RAG Execution ─────────────
    from app.qa.orchestrator import get_orchestrator
    ctx = _load_qa_runtime_context(db, operator)
    orch_res = get_orchestrator().run(
        question,
        db_chunks=ctx["db_chunks"],
        top_k=3,
        user_role=ctx["user_role"],
        students_data=ctx["students_data"],
        companies_data=ctx["companies_data"],
        strict_grounding=True,
        user_id=ctx["user_id"],
        user_name=ctx["user_name"],
        user_department=ctx["user_department"],
        faculty_data=ctx["faculty_data"],
        courses_data=ctx["courses_data"],
        user_leetcode_username=ctx["user_leetcode_username"],
        linked_leetcode_students=ctx["linked_leetcode_students"],
        user_ats_summary=ctx["user_ats_summary"],
        user_mcq_summary=ctx["user_mcq_summary"],
        my_academic_context=ctx["my_academic_context"],
    )
    return AskResponse(
        answer=orch_res["answer"],
        sources=[SourceItem(record_id=s["record_id"], snippet=s["snippet"]) for s in orch_res.get("sources", []) if s.get("record_id")],
        confidence=float(orch_res.get("confidence", 0.0)),
    )

def _scope_students_for_operator(db: Session, all_students: list[dict], operator: Operator) -> list[dict]:
    """Strictly scope student directory rows by role & class/assignment."""
    role = (operator.role or "student").lower()
    if role in ("admin", "placement_officer", "security_analyst"):
        return all_students
    if role == "faculty":
        allowed_qa_ids: set[str] = set()
        try:
            from app.faculty_models import FacultyStudentAssignment
            from app.student_models import StudentProfile
            assigned_op_ids = [
                r[0]
                for r in db.query(FacultyStudentAssignment.student_id)
                .filter(FacultyStudentAssignment.faculty_id == operator.id, FacultyStudentAssignment.is_active == True)  # noqa: E712
                .all()
            ]
            if assigned_op_ids:
                for p in db.query(StudentProfile.qa_student_id).filter(StudentProfile.operator_id.in_(assigned_op_ids)).all():
                    if p[0]:
                        allowed_qa_ids.add(str(p[0]))
        except Exception:
            pass
        fac_dept = (operator.department or "").strip().lower()
        return [
            s for s in all_students
            if str(s.get("id")) in allowed_qa_ids
            or (fac_dept and fac_dept in str(s.get("department") or "").lower())
        ]
    # Student: strictly their own LIVE-* account record only
    try:
        from app.student_models import StudentProfile
        sp = db.query(StudentProfile).filter(StudentProfile.operator_id == operator.id).first()
        if sp and sp.qa_student_id:
            return [s for s in all_students if str(s.get("id")) == str(sp.qa_student_id)]
    except Exception:
        pass
    my_name = (operator.full_name or operator.username or "").strip().lower()
    return [s for s in all_students if s.get("is_live_account") and str(s.get("name") or "").strip().lower() == my_name]


@router.get(
    "/placement/students",
    summary="Get AMYPO students (strictly role- and class-scoped)",
    description="Admins/Placement Officers see all students; Faculty see assigned/department class; Students see only their own record."
)
def get_students(
    sync: bool = Query(default=False, description="Force immediate re-sync of all real student accounts"),
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    from app.core.cache import app_cache
    from app.qa.live_sync import sync_all_real_students

    if sync:
        sync_all_real_students(db)
        hit, data = False, None
    else:
        hit, data = app_cache.get("placement:students")
        if not hit:
            try:
                sync_all_real_students(db)
            except Exception:
                pass

    if not hit:
        students = db.query(Student).all()
        data = [
            {
                "id": s.id,
                "name": s.name,
                "department": s.department,
                "year": s.year,
                "gpa": s.gpa,
                "attendance_pct": s.attendance_pct,
                "skills": s.skills_list,
                "coding_rating": s.coding_rating,
                "is_live_account": str(s.id).startswith("LIVE-"),
            }
            for s in students
        ]
        # Show real student accounts first so live changes are immediately visible
        data.sort(key=lambda x: (0 if x["is_live_account"] else 1, -float(x.get("gpa") or 0)))
        app_cache.set("placement:students", data, ttl_seconds=60.0)

    return _scope_students_for_operator(db, data, operator)


@router.post(
    "/placement/sync",
    summary="Force live synchronization of all real student records across Placement Match, Analytics, and AI Chatbot",
)
def force_placement_sync(
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    from datetime import datetime, timezone
    from app.qa.live_sync import sync_all_real_students
    res = sync_all_real_students(db)
    return {
        "status": "synced",
        **res,
        "synced_at": datetime.now(timezone.utc).isoformat(),
    }

@router.get(
    "/placement/companies",
    summary="Get all 10 recruiting companies",
    description="Returns company hiring criteria, min GPA, min attendance, and required tech stacks."
)
def get_companies(db: Session = Depends(get_db)):
    from app.core.cache import app_cache
    hit, cached = app_cache.get("placement:companies")
    if hit:
        return cached
    companies = db.query(Company).all()
    data = [
        {
            "id": c.id,
            "name": c.name,
            "target_role": c.target_role,
            "min_gpa": c.min_gpa,
            "min_attendance": c.min_attendance,
            "required_skills": c.required_skills_list,
            "package_lpa": c.package_lpa
        }
        for c in companies
    ]
    app_cache.set("placement:companies", data, ttl_seconds=120.0)
    return data

@router.get(
    "/placement/match",
    response_model=PlacementMatchResponse,
    summary="Evaluate placement eligibility with exact mathematical formula",
    description="Formula: Eligibility = (Normalized GPA * 0.40) + (Skills Match % * 0.60). Recommends gap courses if < 60%."
)
def match_placement(
    student_id: str = Query(..., description="Student ID (for example STU001)"),
    company_id: str = Query(..., description="Company ID (for example CMP001)"),
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    # Students may only evaluate their own placement match
    if (operator.role or "student").lower() == "student":
        try:
            from app.student_models import StudentProfile
            sp_own = db.query(StudentProfile).filter(StudentProfile.operator_id == operator.id).first()
            if sp_own and sp_own.qa_student_id and sp_own.qa_student_id != student_id:
                raise HTTPException(status_code=403, detail="Students can only evaluate their own placement eligibility.")
        except HTTPException:
            raise
        except Exception:
            pass
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        from app.qa.live_sync import sync_all_real_students
        sync_all_real_students(db)
        student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail=f"Student '{student_id}' not found.")

    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail=f"Company '{company_id}' not found.")

    res = evaluate_placement_eligibility(student, company, db=db)

    # Enrich with advisory Communication (Voice Interview) & Project/ATS signals if real account exists
    try:
        from app.student_models import MockInterviewAttempt, StudentProfile, StudentResume
        sp = db.query(StudentProfile).filter(StudentProfile.qa_student_id == student.id).first()
        if sp:
            attempts = db.query(MockInterviewAttempt.rubric_score).filter(MockInterviewAttempt.operator_id == sp.operator_id).all()
            if attempts:
                res["communication_score"] = round(sum(float(a[0]) for a in attempts) / len(attempts), 1)
            latest_r = db.query(StudentResume).filter(StudentResume.operator_id == sp.operator_id).order_by(StudentResume.uploaded_at.desc()).first()
            if latest_r and isinstance(latest_r.last_analysis, dict) and latest_r.last_analysis.get("ats_score") is not None:
                res["ats_resume_score"] = float(latest_r.last_analysis["ats_score"])
    except Exception:
        pass

    return PlacementMatchResponse(**res)

def _infer_course_domain(title: str, skills: List[str]) -> str:
    txt = f"{title} {' '.join(skills)}".lower()
    if any(k in txt for k in ("machine learning", "deep learning", "nlp", "pytorch", "tensorflow", "llm", "rag", "ai", "data science", "computer vision", "xgboost")):
        return "AI & ML"
    if any(k in txt for k in ("docker", "kubernetes", "cloud", "aws", "gcp", "azure", "devops", "ci/cd", "linux", "terraform", "redis")):
        return "Cloud & DevOps"
    if any(k in txt for k in ("security", "cyber", "cryptography", "owasp", "penetration", "zero trust", "rbac")):
        return "Security"
    if any(k in txt for k in ("sql", "database", "postgres", "mongo", "warehouse", "etl", "analytics", "spark", "bi")):
        return "Data & SQL"
    if any(k in txt for k in ("react", "next.js", "node", "full stack", "frontend", "backend", "fastapi", "django", "rest api", "graphql", "web", "typescript", "javascript")):
        return "Full-Stack"
    return "DSA & Core"


def _infer_course_difficulty(summary: str, duration_weeks: int) -> str:
    low = (summary or "").lower()
    if "advanced" in low or duration_weeks >= 12:
        return "Advanced"
    if "beginner" in low or duration_weeks <= 6:
        return "Beginner"
    return "Intermediate"


@router.get(
    "/placement/gap-courses",
    summary="Get all available AMYPO courses with difficulty, domain, and targeted skills",
    description="Merges live database catalog entries with the official 40-course AMYPO curriculum catalog."
)
def get_gap_courses(db: Session = Depends(get_db)):
    import json
    from pathlib import Path
    from app.core.cache import app_cache

    hit, cached = app_cache.get("placement:gap_courses_v2")
    if hit:
        return cached

    merged: dict[str, dict] = {}
    # 1. Load official 40-course curriculum JSON first
    json_path = Path(__file__).resolve().parents[2] / "qa" / "datasets" / "amypo_courses.json"
    if json_path.exists():
        try:
            for item in json.loads(json_path.read_text(encoding="utf-8")):
                code = str(item.get("course_code") or "").strip()
                if not code:
                    continue
                skills = list(item.get("targeted_skills") or [])
                dur = int(item.get("duration_weeks") or 8)
                title = str(item.get("title") or code)
                summary = str(item.get("syllabus_summary") or "")
                merged[code] = {
                    "course_code": code,
                    "title": title,
                    "targeted_skills": skills,
                    "duration_weeks": dur,
                    "difficulty": item.get("difficulty") or _infer_course_difficulty(summary, dur),
                    "domain": item.get("domain") or _infer_course_domain(title, skills),
                    "syllabus_summary": summary,
                }
        except Exception:
            pass

    # 2. Overlay / add live database catalog courses (DB entries take precedence)
    for c in db.query(CourseCatalog).all():
        skills = list(c.targeted_skills_list or [])
        dur = int(c.duration_weeks or 8)
        summary = c.syllabus_summary or ""
        merged[c.course_code] = {
            "course_code": c.course_code,
            "title": c.title,
            "targeted_skills": skills,
            "duration_weeks": dur,
            "difficulty": _infer_course_difficulty(summary, dur),
            "domain": _infer_course_domain(c.title, skills),
            "syllabus_summary": summary,
        }

    data = sorted(merged.values(), key=lambda x: (x["domain"], x["course_code"]))
    app_cache.set("placement:gap_courses_v2", data, ttl_seconds=120.0)
    return data


@router.get(
    "/placement/company/{company_id}/recommendations",
    summary="Rank top suitable students for a company role",
)
def recommend_students_for_company(
    company_id: str,
    limit: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_roles("admin", "placement_officer", "faculty", "security_analyst")),
):
    from app.core.cache import app_cache
    cache_key = f"placement:rec:{company_id}:{limit}"
    hit, cached = app_cache.get(cache_key)
    if hit:
        return cached

    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail=f"Company '{company_id}' not found.")

    students = db.query(Student).all()
    evaluated = [evaluate_placement_eligibility(s, company, db=db) for s in students]
    evaluated.sort(key=lambda r: (r["eligibility_score"], r["student_gpa"]), reverse=True)

    eligible_count = sum(1 for r in evaluated if r["is_eligible"])
    avg_score = round(sum(r["eligibility_score"] for r in evaluated) / len(evaluated), 2) if evaluated else 0.0
    missing_freq: dict[str, int] = {}
    for r in evaluated:
        for sk in r["missing_skills"]:
            missing_freq[sk] = missing_freq.get(sk, 0) + 1
    top_missing = sorted(missing_freq.items(), key=lambda x: x[1], reverse=True)[:6]

    data = {
        "company_id": company.id,
        "company_name": company.name,
        "target_role": company.target_role,
        "package_lpa": float(company.package_lpa),
        "total_students": len(evaluated),
        "eligible_count": eligible_count,
        "avg_score": avg_score,
        "top_missing_skills": [{"skill": k, "students_missing": v} for k, v in top_missing],
        "recommendations": evaluated[:limit],
    }
    app_cache.set(cache_key, data, ttl_seconds=60.0)
    return data


class KnowledgeIngestRequest(BaseModel):
    record_id: Optional[str] = None
    title: str = Field(..., min_length=2, max_length=200)
    category: str = Field(default="course", max_length=50)
    content: str = Field(..., min_length=10)


@router.get("/qa/documents", summary="List indexed AMYPO knowledge documents")
def list_knowledge_documents(
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    from app.core.cache import app_cache
    from app.qa.models import KnowledgeChunk

    hit, cached = app_cache.get("qa:docs")
    if hit:
        return cached
    rows = db.query(KnowledgeChunk).order_by(KnowledgeChunk.category.asc(), KnowledgeChunk.record_id.asc()).all()
    data = [
        {
            "record_id": r.record_id,
            "title": r.title,
            "category": r.category,
            "snippet": r.content[:180] + ("…" if len(r.content) > 180 else ""),
            "char_count": len(r.content),
        }
        for r in rows
    ]
    app_cache.set("qa:docs", data, ttl_seconds=60.0)
    return data


@router.post("/qa/ingest", status_code=201, summary="Ingest a new AMYPO document into the local knowledge index")
def ingest_knowledge_document(
    body: KnowledgeIngestRequest,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_roles("admin", "placement_officer", "faculty")),
):
    import re
    from app.qa.models import KnowledgeChunk

    if body.record_id and body.record_id.strip():
        rec_id = body.record_id.strip().upper()[:50]
    else:
        slug = re.sub(r"[^A-Z0-9]+", "-", body.title.upper()).strip("-")[:24] or "DOC"
        cat = re.sub(r"[^A-Z0-9]+", "", body.category.upper())[:8] or "DOC"
        base_id = f"{cat}-{slug}"
        rec_id = base_id
        counter = 1
        while db.query(KnowledgeChunk).filter(KnowledgeChunk.record_id == rec_id).first():
            counter += 1
            rec_id = f"{base_id}-{counter:02d}"

    existing = db.query(KnowledgeChunk).filter(KnowledgeChunk.record_id == rec_id).first()
    if existing:
        existing.title = body.title.strip()
        existing.category = body.category.strip().lower()
        existing.content = body.content.strip()
        existing.embedding_json = None
        db.commit()
        return {"status": "updated", "record_id": rec_id, "title": existing.title, "category": existing.category}

    chunk = KnowledgeChunk(
        record_id=rec_id,
        title=body.title.strip(),
        category=body.category.strip().lower(),
        content=body.content.strip(),
        embedding_json=None,
    )
    db.add(chunk)
    db.commit()
    try:
        from app.core.cache import app_cache
        from app.qa.orchestrator import get_orchestrator
        app_cache.invalidate("qa:")
        get_orchestrator().invalidate_cache()
    except Exception:
        pass
    return {"status": "created", "record_id": rec_id, "title": chunk.title, "category": chunk.category}


@router.delete("/qa/documents/{record_id}", summary="Remove an indexed document from the knowledge base")
def delete_knowledge_document(
    record_id: str,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_roles("admin", "placement_officer")),
):
    from app.qa.models import KnowledgeChunk
    chunk = db.query(KnowledgeChunk).filter(KnowledgeChunk.record_id == record_id).first()
    if not chunk:
        raise HTTPException(status_code=404, detail=f"Document '{record_id}' not found.")
    db.delete(chunk)
    db.commit()
    try:
        from app.core.cache import app_cache
        from app.qa.orchestrator import get_orchestrator
        app_cache.invalidate("qa:")
        get_orchestrator().invalidate_cache()
    except Exception:
        pass
    return {"status": "deleted", "record_id": record_id}


@router.get("/qa/agents", summary="List the 5 specialized multi-agent orchestrator nodes")
def list_qa_agents():
    from app.qa.orchestrator import AGENT_CATALOG
    return AGENT_CATALOG


def _load_qa_runtime_context(db: Session, operator: Operator) -> dict:
    """Load cached KB/catalog data plus strictly role- & class-scoped personal/student data."""
    from app.core.cache import app_cache
    from app.qa.models import KnowledgeChunk

    user_role = (operator.role or "student").lower()
    user_id = operator.id
    user_tenant_id = operator.tenant_id or "amypo-default"
    user_name = (operator.full_name or operator.username).strip()
    user_department = operator.department

    hit, db_chunks = app_cache.get(f"qa:db_chunks:{user_tenant_id}")
    if not hit:
        db_chunks = [
            {
                "record_id": c.record_id,
                "title": c.title,
                "category": c.category,
                "content": c.content,
            }
            for c in db.query(KnowledgeChunk)
            .filter((KnowledgeChunk.tenant_id == user_tenant_id) | (KnowledgeChunk.tenant_id.is_(None)) | (KnowledgeChunk.tenant_id == "amypo-default"))
            .all()
        ]
        app_cache.set(f"qa:db_chunks:{user_tenant_id}", db_chunks, ttl_seconds=60.0)

    s_hit, all_students = app_cache.get("placement:students")
    if not s_hit:
        all_students = [
            {
                "id": s.id,
                "name": s.name,
                "department": s.department,
                "year": s.year,
                "gpa": s.gpa,
                "attendance_pct": s.attendance_pct,
                "skills": s.skills_list,
                "coding_rating": s.coding_rating,
                "is_live_account": str(s.id).startswith("LIVE-"),
            }
            for s in db.query(Student).all()
        ]
        app_cache.set("placement:students", all_students, ttl_seconds=60.0)

    # Strict ABAC scoping: students see ONLY self; faculty see ONLY assigned/department class
    students_data = _scope_students_for_operator(db, all_students, operator)

    c_hit, companies_data = app_cache.get("placement:companies")
    if not c_hit:
        companies_data = [
            {
                "id": c.id,
                "name": c.name,
                "target_role": c.target_role,
                "min_gpa": c.min_gpa,
                "min_attendance": c.min_attendance,
                "required_skills": c.required_skills_list,
                "package_lpa": c.package_lpa,
            }
            for c in db.query(Company).all()
        ]
        app_cache.set("placement:companies", companies_data, ttl_seconds=120.0)

    f_hit, faculty_data = app_cache.get(f"directory:faculty:{user_tenant_id}")
    if not f_hit:
        fac_rows = (
            db.query(Operator)
            .filter(
                Operator.role == "faculty",
                Operator.is_active == True,  # noqa: E712
                Operator.tenant_id == user_tenant_id,
            )
            .all()
        )
        faculty_data = [
            {
                "username": f.username,
                "full_name": f.full_name,
                "department": f.department,
                "email": f.email,
                "phone": f.phone,
            }
            for f in fac_rows
        ]
        app_cache.set(f"directory:faculty:{user_tenant_id}", faculty_data, ttl_seconds=60.0)

    cr_hit, courses_data = app_cache.get("placement:gap_courses")
    if not cr_hit:
        courses_data = [
            {
                "course_code": c.course_code,
                "title": c.title,
                "targeted_skills": c.targeted_skills_list,
                "duration_weeks": c.duration_weeks,
                "syllabus_summary": c.syllabus_summary,
            }
            for c in db.query(CourseCatalog).all()
        ]
        app_cache.set("placement:gap_courses", courses_data, ttl_seconds=120.0)

    user_leetcode_username = None
    user_ats_summary = None
    user_mcq_summary = None
    linked_leetcode_students: list[dict] = []
    my_academic_context: dict = {
        "department": user_department,
        "year": None,
        "semester": None,
        "roll_number": None,
        "cgpa": None,
        "career_goal": None,
        "academics": [],
        "attendance": [],
        "skills": [],
    }
    try:
        from app.student_models import (
            AcademicRecord,
            AttendanceRecord,
            StudentMcqHistory,
            StudentProfile,
            StudentResume,
            StudentSkill,
        )
        sp = db.query(StudentProfile).filter(StudentProfile.operator_id == user_id).first()
        if sp:
            user_leetcode_username = sp.leetcode_username or None
            my_academic_context.update({
                "year": sp.year,
                "semester": sp.semester,
                "roll_number": sp.roll_number,
                "cgpa": sp.current_cgpa,
                "career_goal": sp.career_goal,
            })

        if user_role == "student":
            ac_rows = (
                db.query(AcademicRecord)
                .filter(AcademicRecord.operator_id == user_id)
                .order_by(AcademicRecord.semester.desc(), AcademicRecord.subject_code.asc())
                .all()
            )
            my_academic_context["academics"] = [
                {
                    "semester": r.semester,
                    "subject_code": r.subject_code,
                    "subject_name": r.subject_name,
                    "internal_marks": r.internal_marks,
                    "external_marks": r.external_marks,
                    "grade_point": r.grade_point,
                }
                for r in ac_rows
            ]
            att_rows = (
                db.query(AttendanceRecord)
                .filter(AttendanceRecord.operator_id == user_id)
                .order_by(AttendanceRecord.semester.desc(), AttendanceRecord.subject_name.asc())
                .all()
            )
            my_academic_context["attendance"] = [
                {
                    "semester": a.semester,
                    "subject_name": a.subject_name,
                    "classes_held": a.classes_held,
                    "classes_attended": a.classes_attended,
                }
                for a in att_rows
            ]
            sk_rows = db.query(StudentSkill).filter(StudentSkill.operator_id == user_id).all()
            my_academic_context["skills"] = [s.skill_name for s in sk_rows]

        latest_res = (
            db.query(StudentResume)
            .filter(StudentResume.operator_id == user_id)
            .order_by(StudentResume.uploaded_at.desc())
            .first()
        )
        if latest_res and latest_res.last_analysis:
            user_ats_summary = latest_res.last_analysis

        mcq_rows = (
            db.query(StudentMcqHistory)
            .filter(StudentMcqHistory.operator_id == user_id, StudentMcqHistory.selected_index.isnot(None))
            .all()
        )
        if mcq_rows:
            corr = sum(1 for r in mcq_rows if r.is_correct)
            by_sk: dict[str, dict[str, int]] = {}
            for r in mcq_rows:
                d = by_sk.setdefault(r.skill, {"attempted": 0, "correct": 0})
                d["attempted"] += 1
                if r.is_correct:
                    d["correct"] += 1
            user_mcq_summary = {
                "total_answered": len(mcq_rows),
                "total_correct": corr,
                "accuracy_pct": round((corr / len(mcq_rows)) * 100.0, 1),
                "skill_breakdown": [
                    {
                        "skill": sk,
                        "attempted": v["attempted"],
                        "correct": v["correct"],
                        "accuracy_pct": round((v["correct"] / v["attempted"]) * 100.0, 1),
                    }
                    for sk, v in by_sk.items()
                ],
            }

        if user_role in ("admin", "faculty", "placement_officer", "security_analyst"):
            rows_q = (
                db.query(StudentProfile, Operator)
                .join(Operator, Operator.id == StudentProfile.operator_id)
                .filter(StudentProfile.leetcode_username.isnot(None), StudentProfile.leetcode_username != "")
            )
            if user_role == "faculty" and user_department:
                rows_q = rows_q.filter(Operator.department == user_department)
            linked_leetcode_students = [
                {
                    "name": (op.full_name or op.username).strip(),
                    "leetcode_username": prof.leetcode_username,
                }
                for prof, op in rows_q.all()
            ]
    except Exception:
        pass

    return {
        "user_role": user_role,
        "user_id": user_id,
        "tenant_id": user_tenant_id,
        "user_name": user_name,
        "user_department": user_department,
        "db_chunks": db_chunks,
        "students_data": students_data,
        "companies_data": companies_data,
        "faculty_data": faculty_data,
        "courses_data": courses_data,
        "user_leetcode_username": user_leetcode_username,
        "linked_leetcode_students": linked_leetcode_students,
        "user_ats_summary": user_ats_summary,
        "user_mcq_summary": user_mcq_summary,
        "my_academic_context": my_academic_context,
    }


def _load_system_health_snapshot(db: Session) -> dict:
    """Gather real-time technical diagnostics for Admin / Security Analyst chat queries."""
    from app.core.database import ACTIVE_DB_MODE
    from app.core.redis import is_redis_offline
    from app.models import Incident, SystemSettings
    from app.qa.local_llm import get_local_llm
    from app.qa.semantic_cache import qa_semantic_cache

    open_inc_rows = (
        db.query(Incident)
        .filter(~Incident.status.in_(["resolved", "closed"]))
        .order_by(Incident.created_at.desc())
        .limit(5)
        .all()
    )
    # 1. Recent high/critical security events breakdown for real root-cause answers
    recent_high_rows = (
        db.query(SecurityEvent)
        .filter(SecurityEvent.severity.in_(["high", "critical"]))
        .order_by(SecurityEvent.timestamp.desc())
        .limit(5)
        .all()
    )
    high_sec = (
        db.query(SecurityEvent)
        .filter(SecurityEvent.severity.in_(["high", "critical"]))
        .count()
    )
    blocked_actions = db.query(ActionLog).filter(ActionLog.decision == "block").count()
    lock_row = db.query(SystemSettings).filter(SystemSettings.key == "lockdown_enabled").first()
    lockdown = bool((lock_row.value or {}).get("enabled", False)) if lock_row and isinstance(lock_row.value, dict) else False

    active_model = "1.0.0"
    drift_status = "normal"
    try:
        from app.api.v1.endpoints import get_risk_engine
        re_eng = get_risk_engine()
        active_model = re_eng.model_version or "1.0.0"
        drift_status = re_eng.drift_monitor.get_current_drift_status().get("status", "normal") if hasattr(re_eng.drift_monitor, "get_current_drift_status") else "normal"
    except Exception:
        pass

    return {
        "db_mode": ACTIVE_DB_MODE,
        "redis_connected": not is_redis_offline(),
        "lockdown_enabled": lockdown,
        "open_incidents": len(open_inc_rows),
        "open_incident_titles": [r.title for r in open_inc_rows],
        "high_severity_events": high_sec,
        "recent_high_events": [
            {
                "event_type": ev.event_type,
                "severity": ev.severity,
                "description": ev.description,
                "timestamp": ev.timestamp.isoformat() if ev.timestamp else None,
            }
            for ev in recent_high_rows
        ],
        "blocked_actions": blocked_actions,
        "active_model": active_model,
        "drift_status": drift_status,
        "llm": get_local_llm().status,
        "semantic_cache": qa_semantic_cache.stats,
    }


def _get_or_create_chat_session(db: Session, operator: Operator, session_id: Optional[str], first_question: str):
    from datetime import datetime
    from app.models import ChatSession
    tid = operator.tenant_id or "amypo-default"
    if session_id:
        sess = (
            db.query(ChatSession)
            .filter(ChatSession.id == session_id, ChatSession.operator_id == operator.id)
            .first()
        )
        if sess:
            return sess
    title = (first_question or "New chat").strip()
    if len(title) > 48:
        title = title[:48] + "…"
    sess = ChatSession(tenant_id=tid, operator_id=operator.id, title=title or "New chat")
    db.add(sess)
    db.commit()
    db.refresh(sess)
    return sess


def _persist_chat_turn(
    db: Session,
    sess,
    user_question: str,
    assistant_result: dict,
    ttft_ms: Optional[int] = None,
) -> Optional[str]:
    from datetime import datetime
    from app.models import ChatMessage
    from app.qa.reranker import build_rolling_summary, verify_faithfulness

    try:
        ans = str(assistant_result.get("answer") or "")
        sources = assistant_result.get("sources") or []
        faith = verify_faithfulness(ans, sources)
        assistant_result["faithfulness"] = faith

        db.add(ChatMessage(session_id=sess.id, role="user", content=user_question))
        a_msg = ChatMessage(
            session_id=sess.id,
            role="assistant",
            content=ans,
            intent=assistant_result.get("intent"),
            confidence=str(assistant_result.get("confidence", "")),
            blocked=bool(assistant_result.get("decision") == "block"),
            sources_json=sources,
            agent_trace_json=assistant_result.get("agent_trace") or [],
            latency_ms=int(round(float(assistant_result.get("latency_ms") or 0))),
            ttft_ms=ttft_ms,
            faithfulness_score=(str(faith["score"]) if faith.get("score") is not None else None),
        )
        db.add(a_msg)
        if (sess.title or "New chat") == "New chat" and user_question.strip():
            sess.title = user_question.strip()[:48] + ("…" if len(user_question.strip()) > 48 else "")
        sess.updated_at = datetime.utcnow()

        # Maintain rolling summary for older messages beyond 10 turns
        all_msgs = (
            db.query(ChatMessage)
            .filter(ChatMessage.session_id == sess.id)
            .order_by(ChatMessage.created_at.asc())
            .all()
        )
        if len(all_msgs) > 12:
            older = [{"role": m.role, "content": m.content} for m in all_msgs[:-10]]
            sess.summary = build_rolling_summary(sess.summary, older)

        db.commit()
        return a_msg.id
    except Exception as exc:
        db.rollback()
        logger.warning("Failed to persist chat turn: %s", exc)
        return None


@router.get("/qa/sessions", summary="List caller's private server-side chat sessions")
def list_chat_sessions(
    limit: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    from app.models import ChatMessage, ChatSession
    rows = (
        db.query(ChatSession)
        .filter(ChatSession.operator_id == operator.id)
        .order_by(ChatSession.updated_at.desc())
        .limit(limit)
        .all()
    )
    out = []
    for s in rows:
        cnt = db.query(ChatMessage).filter(ChatMessage.session_id == s.id).count()
        out.append({
            "id": s.id,
            "title": s.title,
            "summary": s.summary,
            "message_count": cnt,
            "updated_at": s.updated_at.isoformat() if s.updated_at else None,
            "created_at": s.created_at.isoformat() if s.created_at else None,
        })
    return out


class SessionCreateRequest(BaseModel):
    title: Optional[str] = Field(default="New chat", max_length=160)


@router.post("/qa/sessions", status_code=201, summary="Create a new private server-side chat session")
def create_chat_session(
    body: SessionCreateRequest,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    from app.models import ChatSession
    sess = ChatSession(
        tenant_id=operator.tenant_id or "amypo-default",
        operator_id=operator.id,
        title=(body.title or "New chat").strip()[:160],
    )
    db.add(sess)
    db.commit()
    db.refresh(sess)
    return {
        "id": sess.id,
        "title": sess.title,
        "summary": sess.summary,
        "message_count": 0,
        "updated_at": sess.updated_at.isoformat() if sess.updated_at else None,
        "messages": [],
    }


@router.get("/qa/sessions/{session_id}", summary="Load full history of a private chat session")
def get_chat_session(
    session_id: str,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    from app.models import ChatMessage, ChatSession
    sess = db.query(ChatSession).filter(ChatSession.id == session_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    if sess.operator_id != operator.id and operator.role != "admin":
        raise HTTPException(status_code=403, detail="Access denied to another user's private chat session.")
    msgs = (
        db.query(ChatMessage)
        .filter(ChatMessage.session_id == sess.id)
        .order_by(ChatMessage.created_at.asc())
        .all()
    )
    return {
        "id": sess.id,
        "title": sess.title,
        "summary": sess.summary,
        "updated_at": sess.updated_at.isoformat() if sess.updated_at else None,
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "intent": m.intent,
                "confidence": float(m.confidence) if m.confidence not in (None, "") else None,
                "blocked": bool(m.blocked),
                "sources": m.sources_json or [],
                "agent_trace": m.agent_trace_json or [],
                "latency_ms": m.latency_ms,
                "ttft_ms": m.ttft_ms,
                "faithfulness_score": float(m.faithfulness_score) if m.faithfulness_score not in (None, "") else None,
                "feedback": m.feedback,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in msgs
        ],
    }


@router.delete("/qa/sessions/{session_id}", summary="Delete a private chat session")
def delete_chat_session(
    session_id: str,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    from app.models import ChatSession
    sess = db.query(ChatSession).filter(ChatSession.id == session_id).first()
    if not sess:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    if sess.operator_id != operator.id and operator.role != "admin":
        raise HTTPException(status_code=403, detail="Cannot delete another user's private chat session.")
    db.delete(sess)
    db.commit()
    return {"status": "deleted", "id": session_id}


@router.post("/qa/chat/stream", summary="Real-time SSE token-streaming 9-agent RAG + GPU Ollama chat")
def multi_agent_chat_stream(
    body: AskRequest,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    import json as _json
    import time as _time
    from fastapi.responses import StreamingResponse
    from app.qa.local_llm import get_local_llm
    from app.qa.orchestrator import ROLE_POLICY_LIMITS, get_orchestrator
    from app.qa.reranker import verify_faithfulness
    from app.qa.semantic_cache import qa_semantic_cache

    tid = operator.tenant_id or "amypo-default"
    role = (operator.role or "student").lower()
    _enforce_qa_role_rate_limit(operator.id, role, ROLE_POLICY_LIMITS)
    question = (body.question or "").strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    sess = _get_or_create_chat_session(db, operator, body.session_id, question)
    # Capture scalar values before returning StreamingResponse (FastAPI closes Depends(get_db) first)
    op_id = operator.id
    sess_id = sess.id
    sess_summary = sess.summary
    has_prior_history = bool(body.history)
    clean_history = [
        {
            "role": str(t.get("role", "")),
            "content": str(t.get("content", ""))[:1200],
            "intent": str(t.get("intent", ""))[:60],
            "blocked": bool(t.get("blocked", False)),
            "trace_detail": str(t.get("trace_detail", ""))[:300],
        }
        for t in (body.history or [])[-10:]
        if isinstance(t, dict) and str(t.get("role", "")).lower() in ("user", "assistant")
    ]
    if sess_summary:
        clean_history = [{"role": "assistant", "content": f"Thread summary: {sess_summary}", "intent": "summary"}] + clean_history

    def _sse(event: str, payload: dict) -> str:
        return f"event: {event}\ndata: {_json.dumps(payload, ensure_ascii=False)}\n\n"

    def _gen():
        from app.core.database import SessionLocal
        from app.models import ChatSession
        stream_db = SessionLocal()
        try:
            op_obj = stream_db.query(Operator).filter(Operator.id == op_id).first()
            sess_obj = stream_db.query(ChatSession).filter(ChatSession.id == sess_id).first()
            if not op_obj or not sess_obj:
                yield _sse("error", {"detail": "Session unavailable."})
                return

            t0 = _time.perf_counter()
            ttft_ms = None
            full_answer = ""

            # Fast-path: check safe semantic cache on first-turn standalone questions
            if not has_prior_history:
                cached = qa_semantic_cache.get(tid, role, question)
                if cached:
                    full_answer = str(cached.get("answer") or "")
                    meta = {
                        "session_id": sess_id,
                        "intent": cached.get("intent"),
                        "sources": cached.get("sources") or [],
                        "confidence": cached.get("confidence", 1.0),
                        "decision": cached.get("decision", "allow"),
                        "blocked": cached.get("decision") == "block",
                        "agent_trace": cached.get("agent_trace") or [],
                        "cache_hit": True,
                    }
                    yield _sse("meta", meta)
                    ttft_ms = int(round((_time.perf_counter() - t0) * 1000))
                    yield _sse("token", {"delta": full_answer})
                    total_ms = round((_time.perf_counter() - t0) * 1000, 1)
                    msg_id = _persist_chat_turn(stream_db, sess_obj, question, {**cached, "latency_ms": total_ms}, ttft_ms=ttft_ms)
                    yield _sse("done", {"message_id": msg_id, "session_id": sess_id, "latency_ms": total_ms, "ttft_ms": ttft_ms, "answer": full_answer})
                    return

            # Run full SafetyGuard + ABAC + Diagnostics + Entity Memory + Hybrid RAG orchestration
            ctx = _load_qa_runtime_context(stream_db, op_obj)
            sys_health = _load_system_health_snapshot(stream_db) if role in ("admin", "security_analyst") else None
            orch = get_orchestrator()

            # Pre-check safety first (fast <50ms)
            safe, risk_level, safety_reason = orch.safety_gate(question)
            if not safe:
                res = orch.run(
                    question, db_chunks=ctx["db_chunks"], top_k=3, user_role=role,
                    students_data=ctx["students_data"], companies_data=ctx["companies_data"],
                    strict_grounding=False, user_id=ctx["user_id"], user_name=ctx["user_name"],
                    user_department=ctx["user_department"], faculty_data=ctx["faculty_data"],
                    courses_data=ctx["courses_data"], history=clean_history, system_health=sys_health,
                )
                full_answer = res["answer"]
                yield _sse("meta", {"session_id": sess_id, "intent": res.get("intent"), "sources": [], "confidence": 0.0, "decision": "block", "blocked": True, "agent_trace": res.get("agent_trace") or []})
                ttft_ms = int(round((_time.perf_counter() - t0) * 1000))
                yield _sse("token", {"delta": full_answer})
                msg_id = _persist_chat_turn(stream_db, sess_obj, question, res, ttft_ms=ttft_ms)
                yield _sse("done", {"message_id": msg_id, "session_id": sess_id, "latency_ms": res.get("latency_ms", ttft_ms), "ttft_ms": ttft_ms, "answer": full_answer})
                return

            llm = get_local_llm()
            from app.qa.context_memory import (
                extract_conversation_state,
                extract_thread_entities,
                is_block_explain_question,
                is_followup_question,
                resolve_entity_followup,
            )
            from app.qa.orchestrator import is_off_topic_query
            conv_state = extract_conversation_state(clean_history)
            ents = extract_thread_entities(clean_history, companies=ctx["companies_data"], students=ctx["students_data"], courses=ctx["courses_data"]) if clean_history else {}
            ent_hit = resolve_entity_followup(question, role, ents, ctx["companies_data"], ctx["students_data"], ctx["courses_data"]) if ents else None
            is_special_structured = (
                is_off_topic_query(question)
                or ent_hit is not None
                or is_block_explain_question(question, conv_state)
                or (conv_state.get("is_diag_context") and is_followup_question(question, conv_state))
            )

            # Quick Hybrid RAG score check: if open-ended and LLM is loaded -> STREAM LIVE from RTX 3050!
            if not is_special_structured:
                hits = orch.retrieve(question, db_chunks=ctx["db_chunks"], top_k=3, user_role=role)
                top_score = hits[0][1] if hits else 0.0
                q_low = question.lower()
                looks_structured = any(k in q_low for k in (
                    "my marks", "my attendance", "my skills", "my class", "my gpa", "my cgpa",
                    "who am i", "faculty", "schedule", "timetable", "leetcode", "company", "companies",
                    "recruiter", "all students", "topper", "best student", "technical issue", "system issue",
                    "system status", "system health", "brief me", "campus readiness", "joke", "minimum attendance",
                    "grading", "condonation", "course catalog", "list courses", "hi", "hello", "hey", "thanks", "bye",
                ))
                if top_score < 0.36 and not looks_structured and llm.is_loaded:
                    trace = [
                        {"agent": "SafetyGuardAgent", "status": "allow", "detail": safety_reason},
                        {"agent": "LocalGenAIAgent", "status": "streaming", "detail": f"Streaming live tokens from {llm.active_backend}."},
                    ]
                    yield _sse("meta", {
                        "session_id": sess_id,
                        "intent": "general_ai",
                        "sources": [],
                        "confidence": 0.75,
                        "decision": "allow",
                        "blocked": False,
                        "agent_trace": trace,
                        "streaming": True,
                    })
                    chunks = []
                    for delta in llm.stream_generate(
                        question,
                        user_role=role,
                        history=clean_history,
                        user_name=ctx["user_name"],
                    ):
                        if ttft_ms is None:
                            ttft_ms = int(round((_time.perf_counter() - t0) * 1000))
                        chunks.append(delta)
                        yield _sse("token", {"delta": delta})
                    full_answer = "".join(chunks).strip()
                    total_ms = round((_time.perf_counter() - t0) * 1000, 1)
                    msg_id = _persist_chat_turn(
                        stream_db, sess_obj, question,
                        {"answer": full_answer, "sources": [], "confidence": 0.75, "intent": "general_ai", "decision": "allow", "agent_trace": trace, "latency_ms": total_ms},
                        ttft_ms=ttft_ms,
                    )
                    yield _sse("done", {"message_id": msg_id, "session_id": sess_id, "latency_ms": total_ms, "ttft_ms": ttft_ms, "answer": full_answer})
                    return

            # Structured / RAG / Diagnostics / RBAC / Entity Memory path (fast deterministic response)
            res = orch.run(
                question,
                db_chunks=ctx["db_chunks"],
                top_k=3,
                user_role=ctx["user_role"],
                students_data=ctx["students_data"],
                companies_data=ctx["companies_data"],
                strict_grounding=False,
                user_id=ctx["user_id"],
                user_name=ctx["user_name"],
                user_department=ctx["user_department"],
                faculty_data=ctx["faculty_data"],
                courses_data=ctx["courses_data"],
                user_leetcode_username=ctx["user_leetcode_username"],
                linked_leetcode_students=ctx["linked_leetcode_students"],
                user_ats_summary=ctx["user_ats_summary"],
                user_mcq_summary=ctx["user_mcq_summary"],
                my_academic_context=ctx["my_academic_context"],
                history=clean_history,
                system_health=sys_health,
            )
            if not has_prior_history:
                qa_semantic_cache.set(tid, role, question, res)
            faith = verify_faithfulness(res.get("answer", ""), res.get("sources") or [])
            res["faithfulness"] = faith
            full_answer = str(res.get("answer") or "")
            yield _sse("meta", {
                "session_id": sess_id,
                "intent": res.get("intent"),
                "sources": res.get("sources") or [],
                "confidence": res.get("confidence", 0.0),
                "decision": res.get("decision", "allow"),
                "blocked": res.get("decision") == "block",
                "agent_trace": res.get("agent_trace") or [],
                "faithfulness": faith,
            })
            ttft_ms = int(round((_time.perf_counter() - t0) * 1000))
            yield _sse("token", {"delta": full_answer})
            total_ms = round((_time.perf_counter() - t0) * 1000, 1)
            msg_id = _persist_chat_turn(stream_db, sess_obj, question, {**res, "latency_ms": total_ms}, ttft_ms=ttft_ms)
            yield _sse("done", {"message_id": msg_id, "session_id": sess_id, "latency_ms": total_ms, "ttft_ms": ttft_ms, "answer": full_answer, "faithfulness": faith})
        finally:
            stream_db.close()

    return StreamingResponse(
        _gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/qa/chat", summary="Run the role- & class-scoped 9-agent Hybrid RAG + Generative LLM pipeline")
def multi_agent_chat(
    body: AskRequest,
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    from app.qa.orchestrator import ROLE_POLICY_LIMITS, get_orchestrator
    from app.qa.semantic_cache import qa_semantic_cache

    tid = operator.tenant_id or "amypo-default"
    role = (operator.role or "student").lower()
    _enforce_qa_role_rate_limit(operator.id, role, ROLE_POLICY_LIMITS)
    clean_history = [
        {
            "role": str(t.get("role", "")),
            "content": str(t.get("content", ""))[:1200],
            "intent": str(t.get("intent", ""))[:60],
            "blocked": bool(t.get("blocked", False)),
            "trace_detail": str(t.get("trace_detail", ""))[:300],
        }
        for t in (body.history or [])[-10:]
        if isinstance(t, dict) and str(t.get("role", "")).lower() in ("user", "assistant")
    ]

    # Only serve semantic cache for standalone first-turn questions (never hijack follow-ups!)
    cached_reply = qa_semantic_cache.get(tid, role, body.question) if not clean_history else None
    if cached_reply is not None:
        return cached_reply

    ctx = _load_qa_runtime_context(db, operator)
    sys_health = _load_system_health_snapshot(db) if role in ("admin", "security_analyst") else None
    result = get_orchestrator().run(
        body.question,
        db_chunks=ctx["db_chunks"],
        top_k=3,
        user_role=ctx["user_role"],
        students_data=ctx["students_data"],
        companies_data=ctx["companies_data"],
        strict_grounding=False,
        user_id=ctx["user_id"],
        user_name=ctx["user_name"],
        user_department=ctx["user_department"],
        faculty_data=ctx["faculty_data"],
        courses_data=ctx["courses_data"],
        user_leetcode_username=ctx["user_leetcode_username"],
        linked_leetcode_students=ctx["linked_leetcode_students"],
        user_ats_summary=ctx["user_ats_summary"],
        user_mcq_summary=ctx["user_mcq_summary"],
        my_academic_context=ctx["my_academic_context"],
        history=clean_history,
        system_health=sys_health,
    )
    if not clean_history:
        qa_semantic_cache.set(tid, role, body.question, result)
    return result


@router.get("/qa/history", summary="Retrieve previously logged student & operator Q&A queries (privacy-scoped)")
def get_qa_query_history(
    limit: int = Query(25, ge=1, le=100),
    db: Session = Depends(get_db),
    operator: Operator = Depends(require_permission("qa:ask")),
):
    caller_role = (operator.role or "student").lower()
    caller_tid = operator.tenant_id or "amypo-default"
    q = db.query(ActionLog).filter(ActionLog.action == "query_database")
    if caller_role == "admin":
        pass
    elif caller_role in ("security_analyst", "faculty", "placement_officer"):
        q = q.filter(ActionLog.tenant_id == caller_tid)
    else:
        q = q.filter(ActionLog.requested_by_operator_id == operator.id)

    total = q.count()
    rows = q.order_by(ActionLog.evaluation_timestamp.desc()).limit(limit).all()
    return {
        "total": total,
        "items": [
            {
                "id": r.id,
                "agent_id": r.agent_id,
                "question": (r.parameters or {}).get("question", ""),
                "decision": r.decision,
                "risk_level": r.risk_level,
                "evaluated_at": r.evaluation_timestamp.isoformat() if r.evaluation_timestamp else None,
            }
            for r in rows
        ],
    }


@router.get("/qa/llm/status", summary="Check offline local LLM status (Qwen2.5-0.5B-Instruct)")
def local_llm_status():
    import os
    from app.qa.local_llm import get_local_llm
    llm = get_local_llm()
    cache_dir = os.path.expanduser("~/.cache/huggingface/hub/models--Qwen--Qwen2.5-0.5B-Instruct")
    return {
        **llm.status,
        "cached_locally": os.path.isdir(cache_dir),
    }
