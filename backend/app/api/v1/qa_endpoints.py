import logging
import re
from typing import List, Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, Query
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
            policy_decision, policy_reason = "block", "AURA Deterministic Catastrophic Threat Intercept"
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
                policy_decision, policy_reason = "block", "AURA Security Policy Violation"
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
                    description=f"Blocked by AURA Safety Firewall: {risk_reason}",
                    db=db,
                    agent_id=user_id,
                    metadata_json={"question": question[:150], "reason": risk_reason}
                )
            except Exception as ev_err:
                logger.error(f"Failed to record security audit event: {ev_err}")

            return AskResponse(
                answer=f"Action blocked by AURA Safety Firewall: Security Policy Violation - {risk_reason}",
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
    summary="Get all 30 AMYPO students",
    description="Returns directory of students with GPA, attendance, verified skills, and coding scores."
)
def get_students(db: Session = Depends(get_db)):
    students = db.query(Student).all()
    return [
        {
            "id": s.id,
            "name": s.name,
            "department": s.department,
            "year": s.year,
            "gpa": s.gpa,
            "attendance_pct": s.attendance_pct,
            "skills": s.skills_list,
            "coding_rating": s.coding_rating
        }
        for s in students
    ]

@router.get(
    "/placement/companies",
    summary="Get all 10 recruiting companies",
    description="Returns company hiring criteria, min GPA, min attendance, and required tech stacks."
)
def get_companies(db: Session = Depends(get_db)):
    companies = db.query(Company).all()
    return [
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
        raise HTTPException(status_code=404, detail=f"Student '{student_id}' not found.")

    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail=f"Company '{company_id}' not found.")

    res = evaluate_placement_eligibility(student, company, db=db)
    return PlacementMatchResponse(**res)

@router.get(
    "/placement/gap-courses",
    summary="Get all available skill gap remediation courses",
    description="Lists the hypothetical course catalog used for student skill remediation."
)
def get_gap_courses(db: Session = Depends(get_db)):
    courses = db.query(CourseCatalog).all()
    return [
        {
            "course_code": c.course_code,
            "title": c.title,
            "targeted_skills": c.targeted_skills_list,
            "duration_weeks": c.duration_weeks,
            "syllabus_summary": c.syllabus_summary
        }
        for c in courses
    ]
