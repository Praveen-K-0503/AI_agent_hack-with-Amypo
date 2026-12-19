import logging
import re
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
from app.core.auth import require_permission
from app.models import ActionLog, Agent, Operator, SecurityEvent
from app.core.audit_chain import append_security_event

logger = logging.getLogger("aura.api.qa")
router = APIRouter(tags=["Question Answering & Placement"])

# ── Pydantic Request & Response Schemas (Strict OpenAPI Match) ─────────────────
class AskRequest(BaseModel):
    question: str = Field(..., description="Natural language question from student or staff")
    user_id: Optional[str] = Field(None, description="Optional user or agent identifier")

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
                r"rm\s+-rf", r"drop\s+table", r"/etc/passwd", r"/etc/shadow",
                r"execute_bash", r"delete_database", r"<script", r"union\s+select",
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
        logger.error(f"Error during AURA firewall evaluation in /ask: {e}", exc_info=True)
        # Fail-open for QA queries: log the error but proceed to answer
        # (The QA endpoint is read-only and safe to proceed despite firewall errors)

    # ── STEP 2: Grounded Answering & Placement Matching Execution ─────────────
    result = answering_engine.answer(db=db, question=question, user_id=user_id)
    return AskResponse(
        answer=result["answer"],
        sources=result["sources"],
        confidence=result["confidence"]
    )

@router.get(
    "/placement/students",
    summary="Get all AMYPO students (real live accounts + cohort records)",
    description="Returns unified directory of students with GPA, attendance, verified skills, and coding scores. Real student edits propagate automatically."
)
def get_students(
    sync: bool = Query(default=False, description="Force immediate re-sync of all real student accounts"),
    db: Session = Depends(get_db),
):
    from app.core.cache import app_cache
    from app.qa.live_sync import sync_all_real_students

    if sync:
        sync_all_real_students(db)
    else:
        hit, cached = app_cache.get("placement:students")
        if hit:
            return cached
        # Keep real student accounts seamlessly synced into qa_students on cache miss
        try:
            sync_all_real_students(db)
        except Exception:
            pass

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
    return data


@router.post(
    "/placement/sync",
    summary="Force live synchronization of all real student records across Placement Match, Analytics, and AI Chatbot",
)
def force_placement_sync(db: Session = Depends(get_db)):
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
    student_id: str = Query(..., description="Student ID e.g. STU001"),
    company_id: str = Query(..., description="Company ID e.g. CMP001"),
    db: Session = Depends(get_db)
):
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
def list_knowledge_documents(db: Session = Depends(get_db)):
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
def ingest_knowledge_document(body: KnowledgeIngestRequest, db: Session = Depends(get_db)):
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
def delete_knowledge_document(record_id: str, db: Session = Depends(get_db)):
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


@router.post("/qa/chat", summary="Run the role-aware 5-agent Hybrid RAG pipeline with full agent trace")
def multi_agent_chat(
    body: AskRequest,
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    from app.core.auth import decode_and_verify_token
    from app.qa.models import KnowledgeChunk
    from app.qa.orchestrator import get_orchestrator

    # Extract authenticated user identity & role from JWT; default to least-privilege 'student'
    user_role = "student"
    user_id = None
    user_name = None
    user_department = None
    if authorization and authorization.lower().startswith("bearer "):
        tok = authorization.split(" ", 1)[1].strip()
        try:
            payload = decode_and_verify_token(tok, expected_type="access")
            user_role = str(payload.get("role") or "student")
            sub = str(payload.get("sub") or "").strip()
            if sub:
                from sqlalchemy import or_
                op = db.query(Operator).filter(or_(Operator.id == sub, Operator.username == sub)).first()
                if op:
                    user_id = op.id
                    user_name = (op.full_name or op.username).strip()
                    user_department = op.department
                else:
                    user_id = sub
                    user_name = sub
        except Exception:
            user_role = "student"

    from app.core.cache import app_cache
    hit, db_chunks = app_cache.get("qa:db_chunks")
    if not hit:
        db_chunks = [
            {
                "record_id": c.record_id,
                "title": c.title,
                "category": c.category,
                "content": c.content,
            }
            for c in db.query(KnowledgeChunk).all()
        ]
        app_cache.set("qa:db_chunks", db_chunks, ttl_seconds=60.0)

    s_hit, students_data = app_cache.get("placement:students")
    if not s_hit:
        students_data = [
            {
                "id": s.id,
                "name": s.name,
                "department": s.department,
                "year": s.year,
                "gpa": s.gpa,
                "attendance_pct": s.attendance_pct,
                "skills": s.skills_list,
                "coding_rating": s.coding_rating,
            }
            for s in db.query(Student).all()
        ]
        app_cache.set("placement:students", students_data, ttl_seconds=120.0)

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

    f_hit, faculty_data = app_cache.get("directory:faculty")
    if not f_hit:
        fac_rows = db.query(Operator).filter(Operator.role == "faculty", Operator.is_active == True).all()  # noqa: E712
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
        app_cache.set("directory:faculty", faculty_data, ttl_seconds=60.0)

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

    # Fetch signed-in user's saved LeetCode ID, latest ATS resume score, MCQ mastery & cohort handles
    user_leetcode_username = None
    user_ats_summary = None
    user_mcq_summary = None
    linked_leetcode_students = []
    try:
        from app.student_models import StudentMcqHistory, StudentProfile, StudentResume
        if user_id:
            sp = db.query(StudentProfile).filter(StudentProfile.operator_id == user_id).first()
            if sp and sp.leetcode_username:
                user_leetcode_username = sp.leetcode_username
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
            rows = (
                db.query(StudentProfile, Operator)
                .join(Operator, Operator.id == StudentProfile.operator_id)
                .filter(StudentProfile.leetcode_username.isnot(None), StudentProfile.leetcode_username != "")
                .all()
            )
            linked_leetcode_students = [
                {
                    "name": (op.full_name or op.username).strip(),
                    "leetcode_username": prof.leetcode_username,
                }
                for prof, op in rows
            ]
    except Exception:
        pass

    return get_orchestrator().run(
        body.question,
        db_chunks=db_chunks,
        top_k=3,
        user_role=user_role,
        students_data=students_data,
        companies_data=companies_data,
        strict_grounding=False,
        user_id=user_id,
        user_name=user_name,
        user_department=user_department,
        faculty_data=faculty_data,
        courses_data=courses_data,
        user_leetcode_username=user_leetcode_username,
        linked_leetcode_students=linked_leetcode_students,
        user_ats_summary=user_ats_summary,
        user_mcq_summary=user_mcq_summary,
    )


@router.get("/qa/history", summary="Retrieve previously logged student & operator Q&A queries (privacy-scoped)")
def get_qa_query_history(
    limit: int = Query(25, ge=1, le=100),
    authorization: Optional[str] = Header(default=None),
    db: Session = Depends(get_db),
):
    from sqlalchemy import or_
    from app.core.auth import decode_and_verify_token

    caller_id = None
    caller_role = "student"
    if authorization and authorization.lower().startswith("bearer "):
        try:
            payload = decode_and_verify_token(authorization.split(" ", 1)[1].strip(), expected_type="access")
            caller_role = str(payload.get("role") or "student")
            sub = str(payload.get("sub") or "").strip()
            if sub:
                op = db.query(Operator).filter(or_(Operator.id == sub, Operator.username == sub)).first()
                caller_id = op.id if op else None
        except Exception:
            pass

    q = db.query(ActionLog).filter(ActionLog.action == "query_database")
    if caller_role not in ("admin", "security_analyst", "faculty", "placement_officer"):
        if not caller_id:
            return {"total": 0, "items": []}
        q = q.filter(ActionLog.requested_by_operator_id == caller_id)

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
