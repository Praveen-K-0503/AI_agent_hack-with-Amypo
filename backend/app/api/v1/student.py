"""AURA Student Intelligence Portal API routes.

Strictly scoped to the authenticated student operator (JWT + role check).
Never trusts a frontend-supplied student_id for private records.
All heuristics and simulated feedback are labeled transparently.
"""
from __future__ import annotations

import hashlib
import io
import logging
import os
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.auth import get_current_operator
from app.core.database import get_db
from app.models import Operator
from app.qa.models import Company, CourseCatalog
from app.student_models import (
    AcademicRecord,
    AttendanceRecord,
    LearningProgress,
    LearningRoadmap,
    MockInterviewAttempt,
    StudentMcqHistory,
    StudentNotification,
    StudentProfile,
    StudentResume,
    StudentSkill,
)

logger = logging.getLogger("aura.student")
router = APIRouter(prefix="/student", tags=["Student Intelligence Portal"])
faculty_router = APIRouter(prefix="/faculty", tags=["Faculty Attendance"])

RESUME_STORAGE_DIR = Path(__file__).resolve().parents[3] / "storage" / "student_resumes"
MAX_RESUME_BYTES = 5 * 1024 * 1024  # 5 MB

# Canonical skill vocabulary for local extraction & gap analysis
SKILL_PATTERNS: Dict[str, str] = {
    "Python": r"\bpython\b",
    "Java": r"\bjava\b",
    "C++": r"\bc\+\+\b",
    "C": r"(?<![a-zA-Z])c(?![a-zA-Z+#])",
    "JavaScript": r"\bjavascript\b|\bjs\b",
    "TypeScript": r"\btypescript\b|\bts\b",
    "React": r"\breact(?:\.js)?\b",
    "Node.js": r"\bnode(?:\.js)?\b",
    "FastAPI": r"\bfastapi\b",
    "Django": r"\bdjango\b",
    "Flask": r"\bflask\b",
    "SQL": r"\bsql\b|\bmysql\b",
    "PostgreSQL": r"\bpostgres(?:ql)?\b",
    "MongoDB": r"\bmongodb\b",
    "DBMS": r"\bdbms\b|\bdatabase management\b",
    "Data Structures": r"\bdata structures?\b|\bdsa\b",
    "Algorithms": r"\balgorithms?\b|\bdynamic programming\b",
    "Operating Systems": r"\boperating systems?\b|\bos\b",
    "Computer Networks": r"\bcomputer networks?\b|\btcp/ip\b|\bhttp\b",
    "OOPS": r"\boops?\b|\bobject[- ]oriented\b",
    "Machine Learning": r"\bmachine learning\b|\bscikit[- ]learn\b|\bxgboost\b",
    "Deep Learning": r"\bdeep learning\b|\bpytorch\b|\btensorflow\b",
    "NLP": r"\bnlp\b|\bnatural language processing\b",
    "Docker": r"\bdocker\b|\bcontainerization\b",
    "Kubernetes": r"\bkubernetes\b|\bk8s\b",
    "AWS": r"\baws\b|\bamazon web services\b",
    "Azure": r"\bazure\b",
    "GCP": r"\bgcp\b|\bgoogle cloud\b",
    "Cloud Systems": r"\bcloud\b|\bcloud computing\b",
    "CI/CD": r"\bci/cd\b|\bgithub actions\b|\bjenkins\b",
    "Git": r"\bgit\b|\bgithub\b",
    "Linux": r"\blinux\b|\bbash\b",
    "Communication": r"\bcommunication\b",
    "Teamwork": r"\bteamwork\b|\bcollaboration\b",
    "Leadership": r"\bleadership\b",
    "Problem Solving": r"\bproblem[- ]solving\b",
}

RESUME_SECTIONS: Dict[str, str] = {
    "Education": r"\beducation\b|\bacademic\b|\buniversity\b|\bb\.tech\b|\bb\.e\b|\bb\.sc\b",
    "Skills": r"\bskills\b|\btechnical skills\b|\btechnologies\b",
    "Projects": r"\bprojects?\b",
    "Experience / Internships": r"\b(experiences?|internships?|interns?|work\s+history|work\s+experience|employment|industrial\s+training|apprenticeship)\b",
    "Certifications": r"\bcertifications?\b|\bcertificates?\b",
    "Contact Information": r"@|\+?\d[\d\s\-]{8,}\d",
}

CAREER_ROADMAP_TEMPLATES: Dict[str, List[Dict[str, Any]]] = {
    "Software Engineer": [
        {"domain": "Data Structures and Algorithms", "topic": "Arrays, Strings, Hashing & Two Pointers", "week": 1, "skills": ["Data Structures", "Algorithms"]},
        {"domain": "Data Structures and Algorithms", "topic": "Trees, Graphs, BFS/DFS & Dynamic Programming", "week": 2, "skills": ["Data Structures", "Algorithms"]},
        {"domain": "Python and Java", "topic": "Core OOP, Collections, Exception Handling & Concurrency", "week": 3, "skills": ["Python", "Java", "OOPS"]},
        {"domain": "DBMS", "topic": "Normalization, Indexing, Transactions & SQL Joins", "week": 4, "skills": ["DBMS", "SQL", "PostgreSQL"]},
        {"domain": "Operating Systems", "topic": "Processes, Threads, Deadlocks & Virtual Memory", "week": 5, "skills": ["Operating Systems"]},
        {"domain": "Computer Networks", "topic": "OSI Model, TCP/UDP, HTTP/HTTPS & DNS", "week": 6, "skills": ["Computer Networks"]},
    ],
    "Full-Stack Developer": [
        {"domain": "Web Development", "topic": "Semantic HTML, Responsive CSS & TypeScript Fundamentals", "week": 1, "skills": ["TypeScript", "JavaScript"]},
        {"domain": "Web Development", "topic": "React Components, State, Hooks & API Integration", "week": 2, "skills": ["React", "TypeScript"]},
        {"domain": "Python and Java", "topic": "REST APIs with FastAPI / Node.js & JWT Auth", "week": 3, "skills": ["FastAPI", "Node.js", "Python"]},
        {"domain": "DBMS", "topic": "Relational Schema Design, PostgreSQL & Query Tuning", "week": 4, "skills": ["SQL", "PostgreSQL", "DBMS"]},
        {"domain": "Data Structures and Algorithms", "topic": "Interview Patterns: Sliding Window, Stacks & Graphs", "week": 5, "skills": ["Data Structures", "Algorithms"]},
        {"domain": "Cloud and DevOps", "topic": "Docker Containerization, CI/CD & Cloud Deployment", "week": 6, "skills": ["Docker", "CI/CD", "AWS"]},
    ],
    "AI / ML Engineer": [
        {"domain": "Python and Java", "topic": "Python, NumPy, Pandas & Clean Data Pipelines", "week": 1, "skills": ["Python"]},
        {"domain": "Machine Learning", "topic": "Supervised Learning, Cross-Validation & Feature Engineering", "week": 2, "skills": ["Machine Learning"]},
        {"domain": "Machine Learning", "topic": "Gradient Boosting, Neural Networks & Evaluation Metrics", "week": 3, "skills": ["Machine Learning", "Deep Learning"]},
        {"domain": "DBMS", "topic": "SQL Analytics & Vector / Embedding Storage", "week": 4, "skills": ["SQL", "PostgreSQL"]},
        {"domain": "Data Structures and Algorithms", "topic": "Complexity Analysis, Trees & Graph Algorithms", "week": 5, "skills": ["Data Structures", "Algorithms"]},
        {"domain": "Cloud and DevOps", "topic": "Model Packaging with Docker & FastAPI Serving", "week": 6, "skills": ["Docker", "FastAPI", "Cloud Systems"]},
    ],
    "Cloud / DevOps Engineer": [
        {"domain": "Operating Systems", "topic": "Linux Administration, Shell Scripting & Networking Basics", "week": 1, "skills": ["Linux", "Operating Systems"]},
        {"domain": "Computer Networks", "topic": "Subnets, Firewalls, Load Balancers & TLS", "week": 2, "skills": ["Computer Networks"]},
        {"domain": "Cloud and DevOps", "topic": "Docker Images, Multi-Stage Builds & Compose", "week": 3, "skills": ["Docker"]},
        {"domain": "Cloud and DevOps", "topic": "Kubernetes Pods, Services, Deployments & Scaling", "week": 4, "skills": ["Kubernetes"]},
        {"domain": "Cloud and DevOps", "topic": "AWS Core Services (IAM, EC2, S3, RDS) & Monitoring", "week": 5, "skills": ["AWS", "Cloud Systems"]},
        {"domain": "Cloud and DevOps", "topic": "CI/CD Pipelines, Security Scanning & IaC Basics", "week": 6, "skills": ["CI/CD", "Git"]},
    ],
}

INTERVIEW_QUESTION_BANK: List[Dict[str, Any]] = [
    {
        "id": "dsa-01",
        "category": "dsa",
        "difficulty": "medium",
        "question": "How would you detect a cycle in a singly linked list in O(1) extra space? Explain time complexity and edge cases.",
        "keywords": ["floyd", "slow", "fast", "two pointer", "o(n)", "o(1)", "null", "empty"],
        "criteria": ["Names the two-pointer (slow/fast) approach", "States time O(n) and space O(1)", "Handles empty or single-node edge cases"],
    },
    {
        "id": "dsa-02",
        "category": "dsa",
        "difficulty": "medium",
        "question": "Compare BFS and DFS on a graph. When would you prefer one over the other?",
        "keywords": ["queue", "stack", "recursion", "shortest path", "unweighted", "memory", "level", "cycle"],
        "criteria": ["Mentions Queue (BFS) and Stack/Recursion (DFS)", "Explains BFS finds shortest path in unweighted graphs", "Discusses memory/use-case trade-offs"],
    },
    {
        "id": "dbms-01",
        "category": "dbms",
        "difficulty": "medium",
        "question": "What are the ACID properties in a relational database, and why is each important?",
        "keywords": ["atomicity", "consistency", "isolation", "durability", "transaction", "rollback", "commit", "constraint"],
        "criteria": ["Defines Atomicity, Consistency, Isolation, Durability", "Connects properties to transactions / rollback", "Provides a concrete example (e.g., bank transfer)"],
    },
    {
        "id": "dbms-02",
        "category": "dbms",
        "difficulty": "easy",
        "question": "Explain database indexing and describe one trade-off of adding too many indexes.",
        "keywords": ["b-tree", "lookup", "read", "write", "insert", "update", "storage", "overhead"],
        "criteria": ["Explains faster read/lookup performance", "Mentions write/update/storage overhead", "References index structure (e.g., B-tree or hash)"],
    },
    {
        "id": "os-01",
        "category": "os",
        "difficulty": "easy",
        "question": "What is the difference between a process and a thread?",
        "keywords": ["memory", "address space", "shared", "context switch", "lightweight", "isolation", "ipc"],
        "criteria": ["Contrasts isolated vs. shared address space", "Mentions context switching cost", "Notes fault isolation or IPC"],
    },
    {
        "id": "os-02",
        "category": "os",
        "difficulty": "medium",
        "question": "List the four Coffman conditions required for a deadlock and one way to prevent or avoid it.",
        "keywords": ["mutual exclusion", "hold and wait", "no preemption", "circular wait", "banker", "ordering", "timeout"],
        "criteria": ["Identifies all four Coffman conditions", "Proposes a valid prevention or avoidance strategy"],
    },
    {
        "id": "cn-01",
        "category": "cn",
        "difficulty": "easy",
        "question": "Compare TCP and UDP. Give one real-world use case for each.",
        "keywords": ["connection", "reliable", "handshake", "order", "latency", "http", "streaming", "dns", "gaming"],
        "criteria": ["Explains connection-oriented/reliable vs. connectionless", "Mentions latency/overhead trade-off", "Gives a valid use case for both"],
    },
    {
        "id": "cn-02",
        "category": "cn",
        "difficulty": "medium",
        "question": "What happens step-by-step after you type a URL in a browser and press Enter?",
        "keywords": ["dns", "ip", "tcp", "tls", "https", "http", "response", "render", "dom"],
        "criteria": ["Covers DNS resolution to IP", "Mentions TCP/TLS handshake", "Covers HTTP request/response and rendering"],
    },
    {
        "id": "oops-01",
        "category": "oops",
        "difficulty": "easy",
        "question": "Explain the four pillars of Object-Oriented Programming with brief examples.",
        "keywords": ["encapsulation", "abstraction", "inheritance", "polymorphism", "class", "interface", "override"],
        "criteria": ["Covers encapsulation, abstraction, inheritance, polymorphism", "Includes concrete examples or mechanisms"],
    },
    {
        "id": "technical-01",
        "category": "technical",
        "difficulty": "medium",
        "question": "Describe a technical project you built. What problem did it solve, what architecture did you choose, and what would you improve?",
        "keywords": ["problem", "architecture", "database", "api", "testing", "scale", "security", "improve", "trade-off"],
        "criteria": ["States problem and user impact clearly", "Explains technical architecture choices", "Reflects on limitations or future improvements"],
    },
    {
        "id": "hr-01",
        "category": "hr",
        "difficulty": "easy",
        "question": "Tell me about a time you faced a tight deadline or disagreement in a team project. How did you handle it?",
        "keywords": ["situation", "task", "action", "result", "communicated", "prioritized", "resolved", "learned", "team"],
        "criteria": ["Uses structured storytelling (STAR: Situation, Task, Action, Result)", "Demonstrates ownership and communication", "Highlights the outcome or lesson learned"],
    },
    {
        "id": "hr-02",
        "category": "hr",
        "difficulty": "easy",
        "question": "Why are you interested in this role, and what skills are you actively developing to prepare?",
        "keywords": ["role", "goal", "learn", "project", "skill", "value", "team", "growth"],
        "criteria": ["Connects personal strengths to the target role", "Mentions concrete ongoing skill development", "Shows clear, realistic career motivation"],
    },
]


# ── Strict Role Dependencies ─────────────────────────────────────────────────
def get_current_student(operator: Operator = Depends(get_current_operator)) -> Operator:
    if operator.role != "student":
        raise HTTPException(
            status_code=403,
            detail="This endpoint is restricted to authenticated student accounts.",
        )
    return operator


def get_current_faculty(operator: Operator = Depends(get_current_operator)) -> Operator:
    if operator.role != "faculty":
        raise HTTPException(
            status_code=403,
            detail="Only faculty members are authorized to mark or update student attendance.",
        )
    return operator


def _get_or_create_profile(db: Session, operator_id: str) -> StudentProfile:
    profile = db.query(StudentProfile).filter(StudentProfile.operator_id == operator_id).first()
    if not profile:
        profile = StudentProfile(operator_id=operator_id)
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


def _extract_pdf_text(file_bytes: bytes) -> tuple[bool, str]:
    """Extract text locally using pypdf if available; otherwise return False transparently."""
    try:
        from pypdf import PdfReader  # type: ignore
    except ImportError:
        return False, ""
    try:
        reader = PdfReader(io.BytesIO(file_bytes))
        pages = [page.extract_text() or "" for page in reader.pages[:20]]
        return True, "\n".join(pages).strip()
    except Exception as exc:
        logger.warning("Local PDF text extraction failed: %s", exc)
        return False, ""


def _analyze_resume_text(text: str) -> Dict[str, Any]:
    lower = text.lower()
    skills = [name for name, pattern in SKILL_PATTERNS.items() if re.search(pattern, lower)]
    education: List[str] = []
    for line in text.splitlines():
        clean = line.strip()
        if (
            clean
            and re.search(r"\b(b\.?\s*tech|b\.?\s*e|b\.?\s*sc|m\.?\s*tech|m\.?\s*sc|cgpa|gpa|university|college|bachelor|master|polytechnic|hsc|sslc)\b", clean, re.I)
            and not re.search(r"\b(tech\s*stack|repo-link|certification|certificate)\b", clean, re.I)
        ):
            education.append(clean[:160])
            if len(education) >= 6:
                break
    missing_sections = [
        section for section, pattern in RESUME_SECTIONS.items() if not re.search(pattern, lower)
    ]
    return {
        "skills": skills,
        "education": education,
        "missing_sections": missing_sections,
    }


def _evaluate_interview_answer(question_obj: Dict[str, Any], answer_text: str) -> Dict[str, Any]:
    lower = answer_text.lower()
    words = [w for w in re.findall(r"[a-z0-9_+#]+", lower) if w]
    word_count = len(words)
    keywords: List[str] = question_obj["keywords"]
    matched_kw = [kw for kw in keywords if kw in lower]
    missing_kw = [kw for kw in keywords if kw not in lower]

    kw_ratio = len(matched_kw) / max(1, len(keywords))
    kw_score = round(kw_ratio * 60.0, 1)

    if word_count >= 45:
        depth_score = 25.0
    elif word_count >= 25:
        depth_score = 18.0
    elif word_count >= 12:
        depth_score = 10.0
    else:
        depth_score = 4.0

    has_structure = bool(re.search(r"\b(first|second|example|for instance|because|therefore|however|trade-?off|time complexity|result)\b", lower))
    structure_score = 15.0 if has_structure else 6.0

    total_score = round(min(100.0, kw_score + depth_score + structure_score), 1)
    strengths: List[str] = []
    improvements: List[str] = []

    if matched_kw:
        strengths.append(f"Covered key concepts: {', '.join(matched_kw[:5])}.")
    if word_count >= 35:
        strengths.append("Provided a reasonably detailed explanation.")
    if has_structure:
        strengths.append("Used structured reasoning or concrete examples.")

    if missing_kw:
        improvements.append(f"Consider addressing: {', '.join(missing_kw[:5])}.")
    if word_count < 25:
        improvements.append("Expand your answer with more technical depth and a brief example.")
    if not has_structure:
        improvements.append("Structure your response clearly (concept -> example -> trade-off/outcome).")

    return {
        "rubric_score": total_score,
        "breakdown": {
            "concept_coverage": kw_score,
            "depth_and_clarity": depth_score,
            "structure_and_examples": structure_score,
        },
        "matched_concepts": matched_kw,
        "missing_concepts": missing_kw,
        "criteria": question_obj["criteria"],
        "strengths": strengths,
        "improvements": improvements,
        "word_count": word_count,
        "evaluation_note": "Simulated rubric feedback for practice only — does not represent actual recruiter decisions.",
    }


def _compute_academic_summary(records: List[AcademicRecord], attendance: List[AttendanceRecord], profile: StudentProfile) -> Dict[str, Any]:
    semester_buckets: Dict[int, Dict[str, float]] = {}
    for rec in records:
        if rec.grade_point is None:
            continue
        b = semester_buckets.setdefault(rec.semester, {"weighted": 0.0, "credits": 0.0})
        b["weighted"] += float(rec.grade_point) * float(rec.credits)
        b["credits"] += float(rec.credits)

    semester_trend = [
        {"semester": sem, "gpa": round(vals["weighted"] / vals["credits"], 2)}
        for sem, vals in sorted(semester_buckets.items())
        if vals["credits"] > 0
    ]

    computed_cgpa: Optional[float] = None
    total_weighted = sum(v["weighted"] for v in semester_buckets.values())
    total_credits = sum(v["credits"] for v in semester_buckets.values())
    if total_credits > 0:
        computed_cgpa = round(total_weighted / total_credits, 2)
    elif profile.current_cgpa is not None:
        computed_cgpa = round(float(profile.current_cgpa), 2)

    total_held = sum(a.classes_held for a in attendance)
    total_attended = sum(a.classes_attended for a in attendance)
    attendance_pct = round((total_attended / total_held) * 100.0, 1) if total_held > 0 else None

    return {
        "current_cgpa": computed_cgpa,
        "attendance_pct": attendance_pct,
        "semester_trend": semester_trend,
        "total_credits": round(total_credits, 1) if total_credits > 0 else 0.0,
        "total_classes_held": total_held,
        "total_classes_attended": total_attended,
    }


# ── Pydantic Schemas ─────────────────────────────────────────────────────────
class StudentProfileUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, max_length=120)
    department: Optional[str] = Field(default=None, max_length=120)
    phone: Optional[str] = Field(default=None, max_length=40)
    roll_number: Optional[str] = Field(default=None, max_length=50)
    year: Optional[int] = Field(default=None, ge=1, le=6)
    semester: Optional[int] = Field(default=None, ge=1, le=12)
    academic_period: Optional[str] = Field(default=None, max_length=64)
    current_cgpa: Optional[float] = Field(default=None, ge=0.0, le=10.0)
    career_goal: Optional[str] = Field(default=None, max_length=120)
    leetcode_username: Optional[str] = Field(default=None, max_length=120)
    bio: Optional[str] = Field(default=None, max_length=1000)


class SkillCreateRequest(BaseModel):
    skill_name: str = Field(..., min_length=1, max_length=80)
    proficiency: str = Field(default="intermediate", pattern="^(beginner|intermediate|advanced)$")


class AcademicRecordCreate(BaseModel):
    semester: int = Field(..., ge=1, le=12)
    subject_code: str = Field(..., min_length=2, max_length=40)
    subject_name: str = Field(..., min_length=2, max_length=150)
    credits: float = Field(default=3.0, gt=0, le=20)
    internal_marks: Optional[float] = Field(default=None, ge=0, le=100)
    external_marks: Optional[float] = Field(default=None, ge=0, le=100)
    grade_point: Optional[float] = Field(default=None, ge=0, le=10)


class AttendanceRecordCreate(BaseModel):
    semester: int = Field(..., ge=1, le=12)
    subject_name: str = Field(..., min_length=2, max_length=150)
    classes_held: int = Field(..., ge=0, le=1000)
    classes_attended: int = Field(..., ge=0, le=1000)


class ResumeAnalyzeRequest(BaseModel):
    company_id: Optional[str] = None
    job_description: Optional[str] = Field(default=None, max_length=8000)


class RoadmapGenerateRequest(BaseModel):
    career_goal: str = Field(..., min_length=2, max_length=120)
    target_company_id: Optional[str] = None


class RoadmapItemUpdate(BaseModel):
    status: str = Field(..., pattern="^(pending|in_progress|completed)$")


class InterviewAttemptCreate(BaseModel):
    question_id: str = Field(..., min_length=2, max_length=64)
    answer_text: str = Field(..., min_length=5, max_length=6000)


# ── Endpoints ────────────────────────────────────────────────────────────────
@router.get("/dashboard", summary="Authenticated student dashboard overview")
def get_student_dashboard(
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_profile(db, student.id)
    academics = db.query(AcademicRecord).filter(AcademicRecord.operator_id == student.id).order_by(AcademicRecord.semester.asc(), AcademicRecord.subject_code.asc()).all()
    attendance = db.query(AttendanceRecord).filter(AttendanceRecord.operator_id == student.id).order_by(AttendanceRecord.semester.asc(), AttendanceRecord.subject_name.asc()).all()
    skills = db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).all()
    resumes = db.query(StudentResume).filter(StudentResume.operator_id == student.id).order_by(StudentResume.uploaded_at.desc()).all()
    roadmap = db.query(LearningRoadmap).filter(LearningRoadmap.operator_id == student.id).order_by(LearningRoadmap.updated_at.desc()).first()
    roadmap_items = (
        db.query(LearningProgress).filter(LearningProgress.roadmap_id == roadmap.id, LearningProgress.operator_id == student.id).all()
        if roadmap else []
    )
    attempts = (
        db.query(MockInterviewAttempt)
        .filter(MockInterviewAttempt.operator_id == student.id)
        .order_by(MockInterviewAttempt.created_at.desc())
        .limit(20)
        .all()
    )
    notifications = (
        db.query(StudentNotification)
        .filter(StudentNotification.operator_id == student.id)
        .order_by(StudentNotification.created_at.desc())
        .limit(5)
        .all()
    )
    unread_count = db.query(StudentNotification).filter(StudentNotification.operator_id == student.id, StudentNotification.is_read.is_(False)).count()

    acad_summary = _compute_academic_summary(academics, attendance, profile)
    roadmap_total = len(roadmap_items)
    roadmap_done = sum(1 for i in roadmap_items if i.status == "completed")
    roadmap_pct = round((roadmap_done / roadmap_total) * 100.0, 1) if roadmap_total > 0 else None

    avg_interview_score = (
        round(sum(a.rubric_score for a in attempts) / len(attempts), 1) if attempts else None
    )

    recommendations: List[Dict[str, str]] = []
    if not resumes:
        recommendations.append({
            "type": "resume",
            "title": "Upload your resume for local skill analysis",
            "reason": "No PDF resume is on file yet. Uploading one helps identify missing sections and skill keywords.",
            "action_tab": "resume",
        })
    elif resumes[0].missing_sections:
        recommendations.append({
            "type": "resume",
            "title": f"Add missing resume section: {resumes[0].missing_sections[0]}",
            "reason": f"Your latest resume ({resumes[0].original_filename}) is missing {len(resumes[0].missing_sections)} standard section(s).",
            "action_tab": "resume",
        })
    if not roadmap:
        recommendations.append({
            "type": "roadmap",
            "title": "Generate your learning roadmap",
            "reason": "Select a target career goal to build a personalized weekly study plan from your current skills.",
            "action_tab": "roadmap",
        })
    else:
        pending_gap = next((i for i in roadmap_items if i.is_skill_gap and i.status != "completed"), None)
        pending_any = pending_gap or next((i for i in roadmap_items if i.status != "completed"), None)
        if pending_any:
            recommendations.append({
                "type": "roadmap",
                "title": f"Complete milestone: {pending_any.topic}",
                "reason": f"Week {pending_any.target_week} milestone under {pending_any.domain}" + (" (identified skill gap)." if pending_any.is_skill_gap else "."),
                "action_tab": "roadmap",
            })
    if acad_summary["attendance_pct"] is not None and acad_summary["attendance_pct"] < 75.0:
        recommendations.append({
            "type": "academic",
            "title": "Review your attendance threshold",
            "reason": f"Your recorded attendance is {acad_summary['attendance_pct']}%, which is below the standard 75% requirement.",
            "action_tab": "academics",
        })
    if not attempts:
        recommendations.append({
            "type": "interview",
            "title": "Practice your first mock interview question",
            "reason": "No interview practice attempts recorded yet. Start with DSA, DBMS, OS, CN, or HR questions.",
            "action_tab": "interviews",
        })
    if not skills:
        recommendations.append({
            "type": "profile",
            "title": "Add your technical skills",
            "reason": "Listing your skills enables accurate skill-gap tracking and roadmap tailoring.",
            "action_tab": "profile",
        })

    return {
        "student": {
            "id": student.id,
            "username": student.username,
            "full_name": student.full_name or student.username,
            "email": student.email,
            "phone": student.phone,
            "department": student.department,
            "roll_number": profile.roll_number,
            "year": profile.year,
            "semester": profile.semester,
            "academic_period": profile.academic_period,
            "career_goal": profile.career_goal,
            "bio": profile.bio,
            "created_at": student.created_at.isoformat() if student.created_at else None,
        },
        "skills": [
            {
                "id": s.id,
                "skill_name": s.skill_name,
                "proficiency": s.proficiency,
                "source": s.source,
            }
            for s in skills
        ],
        "latest_resume": (
            {
                "id": resumes[0].id,
                "original_filename": resumes[0].original_filename,
                "extracted_skills_count": len(resumes[0].extracted_skills or []),
                "missing_sections": resumes[0].missing_sections or [],
                "uploaded_at": resumes[0].uploaded_at.isoformat() if resumes[0].uploaded_at else None,
            }
            if resumes else None
        ),
        "overview": {
            "current_cgpa": acad_summary["current_cgpa"],
            "attendance_pct": acad_summary["attendance_pct"],
            "total_credits": acad_summary["total_credits"],
            "total_classes_held": acad_summary["total_classes_held"],
            "total_classes_attended": acad_summary["total_classes_attended"],
            "placement_readiness": None,  # Not computed unless verified placement match exists
            "skills_count": len(skills),
            "roadmap_goal": roadmap.career_goal if roadmap else None,
            "roadmap_progress_pct": roadmap_pct,
            "roadmap_completed": roadmap_done,
            "roadmap_total": roadmap_total,
            "resume_uploaded": len(resumes) > 0,
            "resume_count": len(resumes),
            "interview_attempts": len(attempts),
            "avg_interview_score": avg_interview_score,
            "unread_notifications": unread_count,
        },
        "academics": {
            "semester_trend": acad_summary["semester_trend"],
            "subjects": [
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
                for r in academics[-8:]
            ],
            "attendance": [
                {
                    "id": a.id,
                    "semester": a.semester,
                    "subject_name": a.subject_name,
                    "classes_held": a.classes_held,
                    "classes_attended": a.classes_attended,
                    "attendance_pct": round((a.classes_attended / a.classes_held) * 100.0, 1) if a.classes_held > 0 else 0.0,
                    "entry_source": a.entry_source,
                }
                for a in attendance[-8:]
            ],
        },
        "recent_attempts": [
            {
                "id": a.id,
                "category": a.category,
                "question_text": a.question_text,
                "rubric_score": a.rubric_score,
                "max_score": a.max_score,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in attempts[:5]
        ],
        "upcoming_activities": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "category": n.category,
                "due_date": n.due_date.isoformat() if n.due_date else None,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in notifications
        ],
        "recommendations": recommendations,
    }


def _sync_live_student(db: Session, operator_id: str) -> None:
    try:
        from app.qa.live_sync import sync_real_student_to_qa
        sync_real_student_to_qa(db, operator_id, commit=True)
    except Exception as exc:
        logger.debug("Live student sync skipped: %s", exc)


@router.get("/profile", summary="Get authenticated student profile and skills")
def get_student_profile(
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_profile(db, student.id)
    skills = db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).order_by(StudentSkill.skill_name.asc()).all()
    return {
        "id": student.id,
        "username": student.username,
        "full_name": student.full_name,
        "email": student.email,
        "department": student.department,
        "phone": student.phone,
        "roll_number": profile.roll_number,
        "year": profile.year,
        "semester": profile.semester,
        "academic_period": profile.academic_period,
        "current_cgpa": profile.current_cgpa,
        "career_goal": profile.career_goal,
        "leetcode_username": profile.leetcode_username,
        "bio": profile.bio,
        "skills": [
            {
                "id": s.id,
                "skill_name": s.skill_name,
                "proficiency": s.proficiency,
                "source": s.source,
            }
            for s in skills
        ],
    }


@router.put("/profile", summary="Update authenticated student profile")
def update_student_profile(
    body: StudentProfileUpdate,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_profile(db, student.id)
    if body.full_name is not None:
        student.full_name = body.full_name.strip() or None
    if body.department is not None:
        student.department = body.department.strip() or None
    if body.phone is not None:
        student.phone = body.phone.strip() or None
    if body.roll_number is not None:
        profile.roll_number = body.roll_number.strip() or None
    if body.year is not None:
        profile.year = body.year
    if body.semester is not None:
        profile.semester = body.semester
    if body.academic_period is not None:
        profile.academic_period = body.academic_period.strip() or None
    if body.current_cgpa is not None:
        profile.current_cgpa = body.current_cgpa
    if body.career_goal is not None:
        profile.career_goal = body.career_goal.strip() or None
    if body.leetcode_username is not None:
        raw_lc = body.leetcode_username.strip()
        if not raw_lc:
            profile.leetcode_username = None
        else:
            from app.qa.leetcode_service import extract_leetcode_username
            normalized_lc = extract_leetcode_username(raw_lc)
            if not normalized_lc:
                raise HTTPException(
                    status_code=400,
                    detail="Invalid LeetCode ID. Enter your username or leetcode.com/u/<username>/ URL.",
                )
            profile.leetcode_username = normalized_lc
    if body.bio is not None:
        profile.bio = body.bio.strip() or None
    db.commit()
    _sync_live_student(db, student.id)
    return get_student_profile(student=student, db=db)


@router.get("/leetcode", summary="Fetch live LeetCode stats for the signed-in student")
def get_my_leetcode_stats(
    refresh: bool = Query(default=False),
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_profile(db, student.id)
    if not profile.leetcode_username:
        return {
            "linked": False,
            "found": False,
            "username": None,
            "message": "Save your LeetCode username in Student Profile to view real-time stats.",
        }
    from app.qa.leetcode_service import fetch_leetcode_profile
    stats = fetch_leetcode_profile(profile.leetcode_username, force_refresh=refresh)
    return {"linked": True, **stats}


@router.get("/leetcode/{username}", summary="Fetch live public LeetCode stats for a given username")
def lookup_leetcode_stats(
    username: str,
    refresh: bool = Query(default=False),
    student: Operator = Depends(get_current_student),
):
    from app.qa.leetcode_service import fetch_leetcode_profile
    return fetch_leetcode_profile(username, force_refresh=refresh)


@router.post("/skills", status_code=201, summary="Add or update a student skill")
def upsert_student_skill(
    body: SkillCreateRequest,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    name = body.skill_name.strip()
    existing = db.query(StudentSkill).filter(
        StudentSkill.operator_id == student.id,
        StudentSkill.skill_name.ilike(name),
    ).first()
    if existing:
        existing.proficiency = body.proficiency
        existing.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(existing)
        _sync_live_student(db, student.id)
        return {"id": existing.id, "skill_name": existing.skill_name, "proficiency": existing.proficiency, "source": existing.source}

    skill = StudentSkill(
        operator_id=student.id,
        skill_name=name,
        proficiency=body.proficiency,
        source="self",
    )
    db.add(skill)
    db.commit()
    db.refresh(skill)
    _sync_live_student(db, student.id)
    return {"id": skill.id, "skill_name": skill.skill_name, "proficiency": skill.proficiency, "source": skill.source}


@router.delete("/skills/{skill_id}", summary="Remove a student skill")
def delete_student_skill(
    skill_id: str,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    skill = db.query(StudentSkill).filter(StudentSkill.id == skill_id, StudentSkill.operator_id == student.id).first()
    if not skill:
        raise HTTPException(status_code=404, detail="Skill not found.")
    db.delete(skill)
    db.commit()
    _sync_live_student(db, student.id)
    return {"status": "deleted", "id": skill_id}


@router.get("/notifications", summary="List authenticated student notifications")
def list_student_notifications(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    q = db.query(StudentNotification).filter(StudentNotification.operator_id == student.id)
    total = q.count()
    unread = q.filter(StudentNotification.is_read.is_(False)).count()
    rows = q.order_by(StudentNotification.created_at.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "unread_count": unread,
        "items": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "category": n.category,
                "due_date": n.due_date.isoformat() if n.due_date else None,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in rows
        ],
    }


@router.patch("/notifications/read-all", summary="Mark all student notifications as read")
def mark_all_notifications_read(
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    updated = (
        db.query(StudentNotification)
        .filter(
            StudentNotification.operator_id == student.id,
            StudentNotification.is_read.is_(False),
        )
        .update({"is_read": True}, synchronize_session=False)
    )
    db.commit()
    return {"marked_read": updated, "unread_count": 0}


@router.patch("/notifications/{notification_id}/read", summary="Mark a student notification as read")
def mark_notification_read(
    notification_id: str,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    note = db.query(StudentNotification).filter(
        StudentNotification.id == notification_id,
        StudentNotification.operator_id == student.id,
    ).first()
    if not note:
        raise HTTPException(status_code=404, detail="Notification not found.")
    note.is_read = True
    db.commit()
    return {"id": note.id, "is_read": True}


@router.get("/academics", summary="Get student academic records and attendance analytics")
def get_student_academics(
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_profile(db, student.id)
    records = (
        db.query(AcademicRecord)
        .filter(AcademicRecord.operator_id == student.id)
        .order_by(AcademicRecord.semester.asc(), AcademicRecord.subject_code.asc())
        .all()
    )
    attendance = (
        db.query(AttendanceRecord)
        .filter(AttendanceRecord.operator_id == student.id)
        .order_by(AttendanceRecord.semester.asc(), AttendanceRecord.subject_name.asc())
        .all()
    )
    summary = _compute_academic_summary(records, attendance, profile)
    return {
        "summary": summary,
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
            for r in records
        ],
        "attendance": [
            {
                "id": a.id,
                "semester": a.semester,
                "subject_name": a.subject_name,
                "classes_held": a.classes_held,
                "classes_attended": a.classes_attended,
                "attendance_pct": round((a.classes_attended / a.classes_held) * 100.0, 1) if a.classes_held > 0 else 0.0,
                "entry_source": a.entry_source,
            }
            for a in attendance
        ],
    }


@router.post("/academics", status_code=201, summary="Add or update a student-entered academic record")
def upsert_academic_record(
    body: AcademicRecordCreate,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    code = body.subject_code.strip().upper()
    existing = db.query(AcademicRecord).filter(
        AcademicRecord.operator_id == student.id,
        AcademicRecord.semester == body.semester,
        AcademicRecord.subject_code == code,
    ).first()
    if existing:
        existing.subject_name = body.subject_name.strip()
        existing.credits = body.credits
        existing.internal_marks = body.internal_marks
        existing.external_marks = body.external_marks
        existing.grade_point = body.grade_point
        existing.recorded_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(existing)
        rec = existing
    else:
        rec = AcademicRecord(
            operator_id=student.id,
            semester=body.semester,
            subject_code=code,
            subject_name=body.subject_name.strip(),
            credits=body.credits,
            internal_marks=body.internal_marks,
            external_marks=body.external_marks,
            grade_point=body.grade_point,
            entry_source="student_entered",
        )
        db.add(rec)
        db.commit()
        db.refresh(rec)
    _sync_live_student(db, student.id)
    return {
        "id": rec.id,
        "semester": rec.semester,
        "subject_code": rec.subject_code,
        "subject_name": rec.subject_name,
        "credits": rec.credits,
        "internal_marks": rec.internal_marks,
        "external_marks": rec.external_marks,
        "grade_point": rec.grade_point,
        "entry_source": rec.entry_source,
    }


@router.delete("/academics/{record_id}", summary="Delete a student academic record")
def delete_academic_record(
    record_id: str,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    rec = db.query(AcademicRecord).filter(AcademicRecord.id == record_id, AcademicRecord.operator_id == student.id).first()
    if not rec:
        raise HTTPException(status_code=404, detail="Academic record not found.")
    db.delete(rec)
    db.commit()
    _sync_live_student(db, student.id)
    return {"status": "deleted", "id": record_id}


@router.post("/attendance", status_code=403, summary="Blocked: attendance can only be marked by faculty")
def upsert_attendance_record(
    body: AttendanceRecordCreate,
    operator: Operator = Depends(get_current_operator),
):
    raise HTTPException(
        status_code=403,
        detail="Only faculty members can mark or update student attendance. Students have read-only access.",
    )


class FacultyAttendanceUpsert(BaseModel):
    student_operator_id: str = Field(..., min_length=1, max_length=120)
    semester: int = Field(..., ge=1, le=12)
    subject_name: str = Field(..., min_length=2, max_length=150)
    classes_held: int = Field(..., ge=0, le=1000)
    classes_attended: int = Field(..., ge=0, le=1000)


@faculty_router.get("/students", summary="List registered student accounts for faculty attendance")
def faculty_list_students(
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    students = (
        db.query(Operator)
        .filter(Operator.role == "student", Operator.is_active.is_(True))
        .order_by(Operator.username.asc())
        .all()
    )
    return [
        {
            "id": s.id,
            "username": s.username,
            "full_name": s.full_name or s.username,
            "email": s.email,
            "department": s.department,
        }
        for s in students
    ]


@faculty_router.get("/attendance", summary="List attendance records marked for students")
def faculty_list_attendance(
    student_operator_id: Optional[str] = Query(default=None),
    semester: Optional[int] = Query(default=None, ge=1, le=12),
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    q = db.query(AttendanceRecord)
    if student_operator_id:
        q = q.filter(AttendanceRecord.operator_id == student_operator_id)
    if semester is not None:
        q = q.filter(AttendanceRecord.semester == semester)
    rows = q.order_by(AttendanceRecord.semester.asc(), AttendanceRecord.subject_name.asc()).all()
    student_map = {
        s.id: (s.full_name or s.username)
        for s in db.query(Operator).filter(Operator.role == "student").all()
    }
    return [
        {
            "id": r.id,
            "student_operator_id": r.operator_id,
            "student_name": student_map.get(r.operator_id, r.operator_id),
            "semester": r.semester,
            "subject_name": r.subject_name,
            "classes_held": r.classes_held,
            "classes_attended": r.classes_attended,
            "attendance_pct": round((r.classes_attended / r.classes_held) * 100.0, 1) if r.classes_held > 0 else 0.0,
            "entry_source": r.entry_source,
            "updated_at": r.updated_at.isoformat() if r.updated_at else None,
        }
        for r in rows
    ]


@faculty_router.post("/attendance", status_code=201, summary="Faculty marks or updates attendance for a student")
def faculty_upsert_attendance(
    body: FacultyAttendanceUpsert,
    faculty: Operator = Depends(get_current_faculty),
    db: Session = Depends(get_db),
):
    target_student = db.query(Operator).filter(
        Operator.id == body.student_operator_id,
        Operator.role == "student",
    ).first()
    if not target_student:
        raise HTTPException(status_code=404, detail="Target student account not found.")
    if body.classes_attended > body.classes_held:
        raise HTTPException(status_code=400, detail="Classes attended cannot exceed classes held.")

    name = body.subject_name.strip()
    existing = db.query(AttendanceRecord).filter(
        AttendanceRecord.operator_id == target_student.id,
        AttendanceRecord.semester == body.semester,
        AttendanceRecord.subject_name.ilike(name),
    ).first()
    if existing:
        existing.classes_held = body.classes_held
        existing.classes_attended = body.classes_attended
        existing.entry_source = "faculty_marked"
        existing.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(existing)
        rec = existing
    else:
        rec = AttendanceRecord(
            operator_id=target_student.id,
            semester=body.semester,
            subject_name=name,
            classes_held=body.classes_held,
            classes_attended=body.classes_attended,
            entry_source="faculty_marked",
        )
        db.add(rec)
        db.commit()
        db.refresh(rec)

    _sync_live_student(db, target_student.id)
    return {
        "id": rec.id,
        "student_operator_id": target_student.id,
        "student_name": target_student.full_name or target_student.username,
        "semester": rec.semester,
        "subject_name": rec.subject_name,
        "classes_held": rec.classes_held,
        "classes_attended": rec.classes_attended,
        "attendance_pct": round((rec.classes_attended / rec.classes_held) * 100.0, 1) if rec.classes_held > 0 else 0.0,
        "entry_source": rec.entry_source,
        "updated_at": rec.updated_at.isoformat() if rec.updated_at else None,
    }


@router.get("/resumes", summary="List authenticated student resumes")
def list_resumes(
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.faculty_models import ResumeReview

    rows = db.query(StudentResume).filter(StudentResume.operator_id == student.id).order_by(StudentResume.uploaded_at.desc()).all()
    r_ids = [r.id for r in rows]
    reviews_by_resume: Dict[str, List[Any]] = {}
    fac_ids = set()
    if r_ids:
        for rv in db.query(ResumeReview).filter(ResumeReview.resume_id.in_(r_ids)).order_by(ResumeReview.reviewed_at.desc()).all():
            reviews_by_resume.setdefault(rv.resume_id, []).append(rv)
            fac_ids.add(rv.faculty_id)
    fac_map = {
        op.id: (op.full_name or op.username)
        for op in db.query(Operator).filter(Operator.id.in_(fac_ids)).all()
    } if fac_ids else {}

    return [
        {
            "id": r.id,
            "original_filename": r.original_filename,
            "size_bytes": r.size_bytes,
            "sha256": r.sha256,
            "text_extracted": r.text_extracted,
            "extracted_skills": r.extracted_skills or [],
            "extracted_education": r.extracted_education or [],
            "missing_sections": r.missing_sections or [],
            "last_analysis": r.last_analysis,
            "is_placement_ready": bool(r.is_placement_ready),
            "placement_target": r.placement_target,
            "shared_with_faculty_at": r.shared_with_faculty_at.isoformat() if r.shared_with_faculty_at else None,
            "faculty_reviews": [
                {
                    "id": rv.id,
                    "faculty_name": fac_map.get(rv.faculty_id, "Faculty Mentor"),
                    "status": rv.status,
                    "comments": rv.comments,
                    "suggestions": rv.suggestions,
                    "reviewed_at": rv.reviewed_at.isoformat() if rv.reviewed_at else None,
                }
                for rv in reviews_by_resume.get(r.id, [])
            ],
            "uploaded_at": r.uploaded_at.isoformat() if r.uploaded_at else None,
        }
        for r in rows
    ]


@router.post("/resumes/upload", status_code=201, summary="Upload and locally parse a PDF resume")
async def upload_resume(
    file: UploadFile = File(...),
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    original_name = os.path.basename(file.filename or "resume.pdf")
    if not original_name.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files (.pdf) are allowed.")

    data = await file.read()
    if len(data) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(data) > MAX_RESUME_BYTES:
        raise HTTPException(status_code=400, detail="Resume exceeds the 5 MB maximum file size.")
    if not data.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Invalid PDF file header.")

    RESUME_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    storage_name = f"{uuid.uuid4().hex}.pdf"
    storage_path = RESUME_STORAGE_DIR / storage_name
    storage_path.write_bytes(data)

    sha256 = hashlib.sha256(data).hexdigest()
    text_ok, extracted_text = _extract_pdf_text(data)
    parsed = _analyze_resume_text(extracted_text) if (text_ok and extracted_text) else {
        "skills": [],
        "education": [],
        "missing_sections": list(RESUME_SECTIONS.keys()) if text_ok else [],
    }

    resume = StudentResume(
        operator_id=student.id,
        original_filename=original_name[:255],
        storage_filename=storage_name,
        size_bytes=len(data),
        sha256=sha256,
        text_extracted=text_ok,
        extracted_text=extracted_text[:50000] if extracted_text else None,
        extracted_skills=parsed["skills"],
        extracted_education=parsed["education"],
        missing_sections=parsed["missing_sections"],
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)
    _sync_live_student(db, student.id)

    return {
        "id": resume.id,
        "original_filename": resume.original_filename,
        "size_bytes": resume.size_bytes,
        "sha256": resume.sha256,
        "text_extracted": resume.text_extracted,
        "extracted_skills": resume.extracted_skills,
        "extracted_education": resume.extracted_education,
        "missing_sections": resume.missing_sections,
        "last_analysis": resume.last_analysis,
        "uploaded_at": resume.uploaded_at.isoformat() if resume.uploaded_at else None,
    }


@router.post("/resumes/{resume_id}/analyze", summary="Analyze resume alignment against a company or job description")
def analyze_resume(
    resume_id: str,
    body: ResumeAnalyzeRequest,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    resume = db.query(StudentResume).filter(StudentResume.id == resume_id, StudentResume.operator_id == student.id).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    if not resume.text_extracted or not resume.extracted_text:
        raise HTTPException(status_code=400, detail="Text extraction is unavailable for this PDF. Ensure it contains selectable text (not a scanned image) and pypdf is installed.")

    target_label = "General Campus Placement Readiness"
    target_skills: List[str] = []
    if body.company_id:
        company = db.query(Company).filter(Company.id == body.company_id).first()
        if not company:
            raise HTTPException(status_code=404, detail="Company not found.")
        target_label = f"{company.name} — {company.target_role}"
        target_skills = list(company.required_skills_list)
    if body.job_description and body.job_description.strip():
        jd_lower = body.job_description.lower()
        for name, pattern in SKILL_PATTERNS.items():
            if re.search(pattern, jd_lower) and name not in target_skills:
                target_skills.append(name)
        if not body.company_id:
            target_label = "Custom Job Description"

    if not target_skills:
        profile = _get_or_create_profile(db, student.id)
        goal = (profile.career_goal or "Software Engineer").strip()
        target_label = f"{goal} (General ATS Profile)"
        gl = goal.lower()
        if "ai" in gl or "ml" in gl or "data" in gl:
            target_skills = ["Python", "Machine Learning", "SQL", "Pandas", "NumPy", "PyTorch", "Docker", "Git"]
        elif "full" in gl or "web" in gl or "front" in gl:
            target_skills = ["JavaScript", "TypeScript", "React", "Node.js", "SQL", "REST API", "Git", "Docker"]
        elif "cloud" in gl or "devops" in gl:
            target_skills = ["Docker", "Kubernetes", "Linux", "AWS", "CI/CD", "Git", "Python", "SQL"]
        else:
            target_skills = ["Python", "Java", "SQL", "DSA", "React", "REST API", "Git", "Docker"]

    from app.qa.ats_analyzer import compute_ats_analysis
    analysis = compute_ats_analysis(
        resume_text=resume.extracted_text,
        extracted_skills=list(resume.extracted_skills or []),
        target_label=target_label,
        target_skills=target_skills,
    )
    resume.last_analysis = analysis
    db.commit()
    return analysis


@router.delete("/resumes/{resume_id}", summary="Delete an uploaded student resume")
def delete_resume(
    resume_id: str,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    resume = db.query(StudentResume).filter(StudentResume.id == resume_id, StudentResume.operator_id == student.id).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    file_path = RESUME_STORAGE_DIR / resume.storage_filename
    if file_path.exists():
        try:
            file_path.unlink()
        except OSError:
            pass
    db.delete(resume)
    db.commit()
    _sync_live_student(db, student.id)
    return {"status": "deleted", "id": resume_id}


class SavePlacementResumeRequest(BaseModel):
    placement_target: Optional[str] = Field(default=None, max_length=160)
    is_placement_ready: bool = True


@router.post("/resumes/{resume_id}/save-for-placement", summary="Save and mark a resume for faculty review & upcoming placement checks")
def save_resume_for_placement(
    resume_id: str,
    body: SavePlacementResumeRequest,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    resume = db.query(StudentResume).filter(
        StudentResume.id == resume_id,
        StudentResume.operator_id == student.id,
    ).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")

    if body.is_placement_ready:
        # Mark this resume as the primary placement-saved resume for faculty
        other_resumes = db.query(StudentResume).filter(
            StudentResume.operator_id == student.id,
            StudentResume.id != resume.id,
        ).all()
        for o in other_resumes:
            o.is_placement_ready = False
        resume.is_placement_ready = True
        resume.placement_target = (body.placement_target or "").strip() or (resume.last_analysis or {}).get("target") or "Upcoming Campus Placement"
        resume.shared_with_faculty_at = datetime.now(timezone.utc)
    else:
        resume.is_placement_ready = False

    db.commit()
    return {
        "id": resume.id,
        "is_placement_ready": bool(resume.is_placement_ready),
        "placement_target": resume.placement_target,
        "shared_with_faculty_at": resume.shared_with_faculty_at.isoformat() if resume.shared_with_faculty_at else None,
    }


@router.post("/resumes/{resume_id}/sync-skills", summary="Sync AI-extracted resume skills into student profile for placement matching")
def sync_resume_skills(
    resume_id: str,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    resume = db.query(StudentResume).filter(
        StudentResume.id == resume_id,
        StudentResume.operator_id == student.id,
    ).first()
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")

    existing = {
        s.skill_name.lower()
        for s in db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).all()
    }
    added: List[str] = []
    for sk in (resume.extracted_skills or []):
        name = sk.strip()
        if name and name.lower() not in existing:
            db.add(StudentSkill(
                operator_id=student.id,
                skill_name=name[:80],
                proficiency="intermediate",
                source="resume",
            ))
            existing.add(name.lower())
            added.append(name)

    db.commit()
    if added:
        _sync_live_student(db, student.id)
    return {"added_count": len(added), "added_skills": added}


@router.get("/roadmap", summary="Get student's active learning roadmap")
def get_roadmap(
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    roadmap = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.operator_id == student.id)
        .order_by(LearningRoadmap.updated_at.desc())
        .first()
    )
    from app.faculty_models import LearningGuidanceNote

    guidance_rows = (
        db.query(LearningGuidanceNote)
        .filter(LearningGuidanceNote.student_id == student.id)
        .order_by(LearningGuidanceNote.created_at.desc())
        .all()
    )
    fac_ids = {g.faculty_id for g in guidance_rows}
    fac_map = {
        op.id: (op.full_name or op.username)
        for op in db.query(Operator).filter(Operator.id.in_(fac_ids)).all()
    } if fac_ids else {}
    guidance_notes = [
        {
            "id": g.id,
            "faculty_name": fac_map.get(g.faculty_id, "Faculty Mentor"),
            "recommendation": g.recommendation,
            "resource_title": g.resource_title,
            "resource_url": g.resource_url,
            "created_at": g.created_at.isoformat() if g.created_at else None,
        }
        for g in guidance_rows
    ]

    if not roadmap:
        return {
            "roadmap": None,
            "available_goals": list(CAREER_ROADMAP_TEMPLATES.keys()),
            "items": [],
            "progress_pct": 0.0,
            "guidance_notes": guidance_notes,
        }

    items = (
        db.query(LearningProgress)
        .filter(LearningProgress.roadmap_id == roadmap.id, LearningProgress.operator_id == student.id)
        .order_by(LearningProgress.target_week.asc(), LearningProgress.domain.asc())
        .all()
    )
    done = sum(1 for i in items if i.status == "completed")
    pct = round((done / len(items)) * 100.0, 1) if items else 0.0

    # Live AI Skill Gap Detector summary (profile + resume vs active career goal template)
    user_skills = {
        s.skill_name.lower()
        for s in db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).all()
    }
    latest_resume = (
        db.query(StudentResume)
        .filter(StudentResume.operator_id == student.id)
        .order_by(StudentResume.uploaded_at.desc())
        .first()
    )
    if latest_resume and latest_resume.extracted_skills:
        user_skills.update(s.lower() for s in latest_resume.extracted_skills)
    template = CAREER_ROADMAP_TEMPLATES.get(roadmap.career_goal, CAREER_ROADMAP_TEMPLATES["Software Engineer"])
    all_goal_skills = sorted({s for t in template for s in t["skills"]})
    covered = [s for s in all_goal_skills if s.lower() in user_skills]
    missing = [s for s in all_goal_skills if s.lower() not in user_skills]

    return {
        "roadmap": {
            "id": roadmap.id,
            "career_goal": roadmap.career_goal,
            "updated_at": roadmap.updated_at.isoformat() if roadmap.updated_at else None,
        },
        "available_goals": list(CAREER_ROADMAP_TEMPLATES.keys()),
        "progress_pct": pct,
        "completed_count": done,
        "total_count": len(items),
        "skill_gap_summary": {
            "total_required": len(all_goal_skills),
            "covered": covered,
            "missing": missing,
            "coverage_pct": round((len(covered) / max(1, len(all_goal_skills))) * 100.0, 1),
        },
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
        "guidance_notes": guidance_notes,
    }


@router.post("/roadmap/generate", status_code=201, summary="Generate a personalized learning roadmap from student skills")
def generate_roadmap(
    body: RoadmapGenerateRequest,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    profile = _get_or_create_profile(db, student.id)
    profile.career_goal = body.career_goal.strip()

    user_skills = {
        s.skill_name.lower()
        for s in db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).all()
    }
    latest_resume = (
        db.query(StudentResume)
        .filter(StudentResume.operator_id == student.id)
        .order_by(StudentResume.uploaded_at.desc())
        .first()
    )
    if latest_resume and latest_resume.extracted_skills:
        user_skills.update(s.lower() for s in latest_resume.extracted_skills)

    # Replace existing roadmap items cleanly for this student
    old_roadmaps = db.query(LearningRoadmap).filter(LearningRoadmap.operator_id == student.id).all()
    for rm in old_roadmaps:
        db.delete(rm)
    db.flush()

    roadmap = LearningRoadmap(operator_id=student.id, career_goal=body.career_goal.strip())
    db.add(roadmap)
    db.flush()

    template = CAREER_ROADMAP_TEMPLATES.get(body.career_goal.strip(), CAREER_ROADMAP_TEMPLATES["Software Engineer"])
    for item in template:
        req_lower = {s.lower() for s in item["skills"]}
        is_gap = len(req_lower.difference(user_skills)) > 0
        db.add(LearningProgress(
            roadmap_id=roadmap.id,
            operator_id=student.id,
            domain=item["domain"],
            topic=item["topic"],
            target_week=item["week"],
            is_skill_gap=is_gap,
            status="pending",
        ))

    if body.target_company_id:
        company = db.query(Company).filter(Company.id == body.target_company_id).first()
        if company:
            missing_company_skills = [
                sk for sk in company.required_skills_list if sk.lower() not in user_skills
            ]
            if missing_company_skills:
                courses = db.query(CourseCatalog).all()
                week_idx = len(template) + 1
                added_courses = set()
                for c in courses:
                    c_skills = set(c.targeted_skills_list)
                    overlap = [sk for sk in missing_company_skills if sk in c_skills]
                    if overlap and c.course_code not in added_courses:
                        added_courses.add(c.course_code)
                        db.add(LearningProgress(
                            roadmap_id=roadmap.id,
                            operator_id=student.id,
                            domain=f"Skill Gap · {company.name}",
                            topic=f"{c.title} ({', '.join(overlap)})",
                            target_week=week_idx,
                            is_skill_gap=True,
                            status="pending",
                        ))
                        week_idx += 1

    db.flush()
    _apply_adaptive_signals(db, student, roadmap)
    db.commit()
    return get_roadmap(student=student, db=db)


def _apply_adaptive_signals(
    db: Session,
    student: Operator,
    roadmap: LearningRoadmap,
) -> tuple[List[Dict[str, str]], int]:
    """Evaluate live MCQ, LeetCode, Interview, Resume, and Skill Gap signals and inject adaptive milestones."""
    items = (
        db.query(LearningProgress)
        .filter(LearningProgress.roadmap_id == roadmap.id, LearningProgress.operator_id == student.id)
        .all()
    )
    existing_topics_low = {i.topic.lower() for i in items}
    next_week = max((i.target_week for i in items), default=0) + 1

    user_skills = {
        s.skill_name.lower()
        for s in db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).all()
    }
    latest_resume = (
        db.query(StudentResume)
        .filter(StudentResume.operator_id == student.id)
        .order_by(StudentResume.uploaded_at.desc())
        .first()
    )
    if latest_resume and latest_resume.extracted_skills:
        user_skills.update(s.lower() for s in latest_resume.extracted_skills)

    adaptations: List[Dict[str, str]] = []

    # Signal A: Weak MCQ skills (< 65% accuracy, >= 2 attempts)
    mcq_rows = db.query(StudentMcqHistory).filter(
        StudentMcqHistory.operator_id == student.id,
        StudentMcqHistory.selected_index.isnot(None),
    ).all()
    mcq_by_skill: Dict[str, List[bool]] = {}
    for mr in mcq_rows:
        mcq_by_skill.setdefault(mr.skill, []).append(bool(mr.is_correct))
    for sk, results in mcq_by_skill.items():
        if len(results) >= 2:
            acc = (sum(1 for r in results if r) / len(results)) * 100.0
            if acc < 65.0:
                title = f"Adaptive Practice: Strengthen {sk} ({round(acc)}% MCQ accuracy)"
                if not any(f"strengthen {sk.lower()}" in t for t in existing_topics_low):
                    db.add(LearningProgress(
                        roadmap_id=roadmap.id,
                        operator_id=student.id,
                        domain="Adaptive · Quiz Signal",
                        topic=title,
                        target_week=next_week,
                        is_skill_gap=True,
                        status="pending",
                    ))
                    existing_topics_low.add(title.lower())
                    adaptations.append({"signal": "MCQ Accuracy", "reason": f"{sk} accuracy is {round(acc)}% across {len(results)} attempts.", "added": title})
                    next_week += 1

    # Signal B: Latest LeetCode snapshot limited-practice DSA topics
    from app.faculty_models import LeetCodeSnapshot
    lc_snap = (
        db.query(LeetCodeSnapshot)
        .filter(LeetCodeSnapshot.student_id == student.id)
        .order_by(LeetCodeSnapshot.synced_at.desc())
        .first()
    )
    if lc_snap and lc_snap.topic_counts_json:
        for tp in ["Arrays", "Hashing", "Binary Search", "Trees", "Graphs", "Dynamic Programming"]:
            solved = int(lc_snap.topic_counts_json.get(tp, 0))
            if solved < 5:
                title = f"Adaptive DSA Focus: {tp} ({solved} solved on LeetCode)"
                if not any(f"adaptive dsa focus: {tp.lower()}" in t for t in existing_topics_low):
                    db.add(LearningProgress(
                        roadmap_id=roadmap.id,
                        operator_id=student.id,
                        domain="Adaptive · Coding Signal",
                        topic=title,
                        target_week=next_week,
                        is_skill_gap=True,
                        status="pending",
                    ))
                    existing_topics_low.add(title.lower())
                    adaptations.append({"signal": "LeetCode DSA", "reason": f"Only {solved} recorded problem(s) in {tp}.", "added": title})
                    next_week += 1
                    break

    # Signal C: Mock interview low rubric score (< 60%)
    attempts = db.query(MockInterviewAttempt).filter(MockInterviewAttempt.operator_id == student.id).order_by(MockInterviewAttempt.created_at.desc()).limit(5).all()
    if attempts:
        avg_score = sum((a.rubric_score / max(1, a.max_score)) * 100.0 for a in attempts) / len(attempts)
        if avg_score < 60.0:
            title = f"Adaptive Interview Prep: Structured STAR & Technical Drills ({round(avg_score)}% avg)"
            if not any("adaptive interview prep" in t for t in existing_topics_low):
                db.add(LearningProgress(
                    roadmap_id=roadmap.id,
                    operator_id=student.id,
                    domain="Adaptive · Interview Signal",
                    topic=title,
                    target_week=next_week,
                    is_skill_gap=True,
                    status="pending",
                ))
                existing_topics_low.add(title.lower())
                adaptations.append({"signal": "Mock Interviews", "reason": f"Recent average interview rubric is {round(avg_score)}%.", "added": title})
                next_week += 1

    # Signal D: Resume missing sections
    if latest_resume and latest_resume.missing_sections:
        missing_sec = ", ".join(latest_resume.missing_sections[:3])
        title = f"Adaptive Career Prep: Add {missing_sec} to Resume"
        if not any("adaptive career prep:" in t for t in existing_topics_low):
            db.add(LearningProgress(
                roadmap_id=roadmap.id,
                operator_id=student.id,
                domain="Adaptive · Resume Signal",
                topic=title,
                target_week=next_week,
                is_skill_gap=True,
                status="pending",
            ))
            existing_topics_low.add(title.lower())
            adaptations.append({"signal": "Resume ATS", "reason": f"Missing section(s): {missing_sec}.", "added": title})
            next_week += 1

    # Signal E: Top detected missing role skills (guarantees meaningful adaptive remediation even for new accounts)
    template = CAREER_ROADMAP_TEMPLATES.get(roadmap.career_goal, CAREER_ROADMAP_TEMPLATES["Software Engineer"])
    all_goal_skills = sorted({s for t in template for s in t["skills"]})
    missing_skills = [s for s in all_goal_skills if s.lower() not in user_skills]
    if not adaptations and missing_skills:
        for sk in missing_skills[:2]:
            title = f"Adaptive Skill Bridge: Hands-on {sk} Sprint"
            if not any(f"adaptive skill bridge: hands-on {sk.lower()}" in t for t in existing_topics_low):
                db.add(LearningProgress(
                    roadmap_id=roadmap.id,
                    operator_id=student.id,
                    domain="Adaptive · Skill Gap Signal",
                    topic=title,
                    target_week=next_week,
                    is_skill_gap=True,
                    status="pending",
                ))
                existing_topics_low.add(title.lower())
                adaptations.append({"signal": "Skill Gap Detector", "reason": f"{sk} is required for {roadmap.career_goal} and not yet in your profile/resume.", "added": title})
                next_week += 1

    # Refresh is_skill_gap flags for existing template items
    updated_gaps = 0
    req_by_topic = {t["topic"].lower(): {s.lower() for s in t["skills"]} for t in template}
    for item in items:
        if item.topic.lower() in req_by_topic:
            new_gap = len(req_by_topic[item.topic.lower()].difference(user_skills)) > 0
            if new_gap != item.is_skill_gap:
                item.is_skill_gap = new_gap
                updated_gaps += 1

    return adaptations, updated_gaps


@router.post("/roadmap/adapt", summary="Dynamically adapt the student's roadmap from live MCQ, interview, skill, resume, and LeetCode signals")
def adapt_roadmap(
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    roadmap = (
        db.query(LearningRoadmap)
        .filter(LearningRoadmap.operator_id == student.id)
        .order_by(LearningRoadmap.updated_at.desc())
        .first()
    )
    if not roadmap:
        raise HTTPException(status_code=400, detail="Generate a learning roadmap first before running adaptive learning.")

    adaptations, updated_gaps = _apply_adaptive_signals(db, student, roadmap)
    roadmap.updated_at = datetime.now(timezone.utc)
    db.commit()
    res = get_roadmap(student=student, db=db)
    res["adaptations"] = adaptations
    res["gaps_refreshed"] = updated_gaps
    return res


@router.patch("/roadmap/items/{item_id}", summary="Update a learning roadmap milestone status")
def update_roadmap_item(
    item_id: str,
    body: RoadmapItemUpdate,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    item = db.query(LearningProgress).filter(
        LearningProgress.id == item_id,
        LearningProgress.operator_id == student.id,
    ).first()
    if not item:
        raise HTTPException(status_code=404, detail="Roadmap item not found.")
    item.status = body.status
    item.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": item.id, "status": item.status}


@router.get("/interviews/questions", summary="List mock interview practice questions")
def list_interview_questions(
    category: Optional[str] = Query(default=None),
    student: Operator = Depends(get_current_student),
):
    items = INTERVIEW_QUESTION_BANK
    if category and category.lower() != "all":
        items = [q for q in items if q["category"] == category.lower()]
    return [
        {
            "id": q["id"],
            "category": q["category"],
            "difficulty": q["difficulty"],
            "question": q["question"],
            "criteria": q["criteria"],
        }
        for q in items
    ]


@router.post("/interviews/attempts", status_code=201, summary="Submit a mock interview answer for transparent rubric feedback")
def submit_interview_attempt(
    body: InterviewAttemptCreate,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    q = next((x for x in INTERVIEW_QUESTION_BANK if x["id"] == body.question_id), None)
    if not q:
        raise HTTPException(status_code=404, detail="Interview question not found.")

    feedback = _evaluate_interview_answer(q, body.answer_text.strip())
    attempt = MockInterviewAttempt(
        operator_id=student.id,
        category=q["category"],
        question_id=q["id"],
        question_text=q["question"],
        answer_text=body.answer_text.strip(),
        rubric_score=feedback["rubric_score"],
        max_score=100.0,
        feedback_json=feedback,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return {
        "id": attempt.id,
        "category": attempt.category,
        "question_id": attempt.question_id,
        "question_text": attempt.question_text,
        "rubric_score": attempt.rubric_score,
        "max_score": attempt.max_score,
        "feedback": attempt.feedback_json,
        "created_at": attempt.created_at.isoformat() if attempt.created_at else None,
    }


@router.get("/interviews/attempts", summary="Get authenticated student's mock interview attempt history")
def list_interview_attempts(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    q = db.query(MockInterviewAttempt).filter(MockInterviewAttempt.operator_id == student.id)
    total = q.count()
    rows = q.order_by(MockInterviewAttempt.created_at.desc()).offset(offset).limit(limit).all()
    return {
        "total": total,
        "items": [
            {
                "id": a.id,
                "category": a.category,
                "question_id": a.question_id,
                "question_text": a.question_text,
                "answer_text": a.answer_text,
                "rubric_score": a.rubric_score,
                "max_score": a.max_score,
                "feedback": a.feedback_json,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in rows
        ],
    }


# ── Dedicated Voice Interview Agent (Voice Q&A → Unique MCQs → Full Evaluation) ──
class VoiceSessionStartRequest(BaseModel):
    count: int = Field(default=3, ge=1, le=5)
    category: str = Field(default="all", max_length=40)


class VoiceTurnRequest(BaseModel):
    question_id: str
    answer_text: str = Field(..., min_length=3, max_length=5000)
    is_last: bool = False


class FinalEvaluationRequest(BaseModel):
    voice_attempt_ids: List[str] = Field(default_factory=list)
    mcq_attempt_ids: List[str] = Field(default_factory=list)
    coding_attempt_id: Optional[str] = None


class CodingSubmitRequest(BaseModel):
    challenge_id: str
    code: str = Field(..., min_length=5, max_length=20000)
    language: str = Field(default="python", max_length=20)


@router.post("/interview-agent/start", summary="Start a guided VoiceInterviewAgent spoken placement session")
def start_voice_interview_agent(
    body: VoiceSessionStartRequest,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.qa.voice_interview_agent import VOICE_AGENT_META, build_voice_session_questions

    profile = _get_or_create_profile(db, student.id)
    skills = [s.skill_name for s in db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).all()]
    seen_q_rows = (
        db.query(MockInterviewAttempt.question_id)
        .filter(
            MockInterviewAttempt.operator_id == student.id,
            ~MockInterviewAttempt.question_id.like("CODING:%"),
        )
        .all()
    )
    seen_ids = {r[0] for r in seen_q_rows if r[0]}
    questions = build_voice_session_questions(
        INTERVIEW_QUESTION_BANK,
        student_skills=skills,
        career_goal=profile.career_goal,
        count=body.count,
        category=body.category,
        student_id=student.id,
        seen_question_ids=seen_ids,
        student_name=student.full_name or student.username,
    )
    first_name = (student.full_name or student.username or "Candidate").split()[0]
    welcome_speech = (
        f"Welcome {first_name}! I am your AMYPO Voice Interviewer. "
        f"Listen carefully—questions are spoken aloud without text prompts. "
        f"We will complete {len(questions)} spoken questions starting with your introduction, "
        f"then move to your unique Skill MCQs and coding challenge."
    )
    return {
        "agent": VOICE_AGENT_META,
        "candidate_name": student.full_name or student.username,
        "welcome_speech": welcome_speech,
        "questions": questions,
    }


@router.post("/interview-agent/turn", summary="Score one spoken answer and return natural spoken agent feedback")
def submit_voice_interview_turn(
    body: VoiceTurnRequest,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.qa.voice_interview_agent import build_spoken_turn_feedback

    q = next((x for x in INTERVIEW_QUESTION_BANK if x["id"] == body.question_id), None)
    if not q:
        raise HTTPException(status_code=404, detail="Interview question not found.")

    feedback = _evaluate_interview_answer(q, body.answer_text.strip())
    attempt = MockInterviewAttempt(
        operator_id=student.id,
        category=q["category"],
        question_id=q["id"],
        question_text=q["question"],
        answer_text=body.answer_text.strip(),
        rubric_score=feedback["rubric_score"],
        max_score=100.0,
        feedback_json=feedback,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)

    spoken_feedback = build_spoken_turn_feedback(
        attempt.rubric_score,
        feedback.get("strengths", []),
        feedback.get("improvements", []),
        is_last=body.is_last,
    )
    return {
        "attempt_id": attempt.id,
        "category": attempt.category,
        "question_id": attempt.question_id,
        "question_text": attempt.question_text,
        "rubric_score": attempt.rubric_score,
        "max_score": attempt.max_score,
        "feedback": feedback,
        "spoken_feedback": spoken_feedback,
    }


@router.post("/interview-agent/final-report", summary="Compute complete unified Voice + MCQ placement evaluation report")
def get_final_placement_evaluation(
    body: FinalEvaluationRequest,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.qa.voice_interview_agent import compute_final_evaluation

    voice_turns: List[Dict[str, Any]] = []
    if body.voice_attempt_ids:
        rows = db.query(MockInterviewAttempt).filter(
            MockInterviewAttempt.operator_id == student.id,
            MockInterviewAttempt.id.in_(body.voice_attempt_ids),
        ).all()
        for r in rows:
            fb = r.feedback_json or {}
            voice_turns.append({
                "attempt_id": r.id,
                "category": r.category,
                "question_text": r.question_text,
                "rubric_score": r.rubric_score,
                "breakdown": fb.get("breakdown") or {},
            })

    mcq_results: List[Dict[str, Any]] = []
    if body.mcq_attempt_ids:
        mrows = db.query(StudentMcqHistory).filter(
            StudentMcqHistory.operator_id == student.id,
            StudentMcqHistory.id.in_(body.mcq_attempt_ids),
        ).all()
        for m in mrows:
            mcq_results.append({
                "attempt_id": m.id,
                "skill": m.skill,
                "is_correct": bool(m.is_correct),
                "question": m.question_text,
            })

    coding_result: Optional[Dict[str, Any]] = None
    if body.coding_attempt_id:
        crow = db.query(MockInterviewAttempt).filter(
            MockInterviewAttempt.operator_id == student.id,
            MockInterviewAttempt.id == body.coding_attempt_id,
            MockInterviewAttempt.question_id.like("CODING:%"),
        ).first()
        if crow and isinstance(crow.feedback_json, dict):
            coding_result = crow.feedback_json

    return compute_final_evaluation(
        student_name=student.full_name or student.username,
        voice_turns=voice_turns,
        mcq_results=mcq_results,
        coding_result=coding_result,
    )


@router.post("/interview-agent/coding/start", summary="Assign a per-student unique coding challenge for Phase 3")
def start_coding_challenge(
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.qa.voice_interview_agent import select_unique_coding_challenge

    profile = _get_or_create_profile(db, student.id)
    skills = [s.skill_name for s in db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).all()]
    seen_rows = (
        db.query(MockInterviewAttempt.question_id)
        .filter(
            MockInterviewAttempt.operator_id == student.id,
            MockInterviewAttempt.question_id.like("CODING:%"),
        )
        .all()
    )
    seen_ids = {r[0].split("CODING:", 1)[1] for r in seen_rows if r[0] and "CODING:" in r[0]}
    challenge = select_unique_coding_challenge(
        student_id=student.id,
        student_skills=skills,
        career_goal=profile.career_goal,
        seen_coding_ids=seen_ids,
    )
    return {"challenge": challenge}


@router.post("/interview-agent/coding/submit", summary="Evaluate and record a student coding challenge submission")
def submit_coding_challenge(
    body: CodingSubmitRequest,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.qa.voice_interview_agent import CODING_CHALLENGE_BANK, evaluate_coding_submission

    challenge = next((c for c in CODING_CHALLENGE_BANK if c["id"] == body.challenge_id), None)
    if not challenge:
        raise HTTPException(status_code=404, detail="Coding challenge not found.")

    eval_res = evaluate_coding_submission(challenge, body.code, body.language)
    attempt = MockInterviewAttempt(
        operator_id=student.id,
        category="dsa",
        question_id=f"CODING:{challenge['id']}",
        question_text=challenge["title"],
        answer_text=body.code,
        rubric_score=eval_res["score"],
        max_score=100.0,
        feedback_json=eval_res,
    )
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return {"attempt_id": attempt.id, **eval_res}


# ── Skill-Based Adaptive Non-Repeating MCQ Engine ────────────────────────────
class McqGenerateRequest(BaseModel):
    count: int = Field(default=5, ge=1, le=15)
    focus_skill: Optional[str] = Field(default=None, max_length=60)


class McqAnswerItem(BaseModel):
    attempt_id: str
    selected_index: int = Field(..., ge=0, le=3)


class McqSubmitRequest(BaseModel):
    answers: List[McqAnswerItem] = Field(..., min_length=1)


@router.get("/mcqs/stats", summary="Get student's unique non-repeating MCQ mastery statistics")
def get_mcq_stats(
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    rows = db.query(StudentMcqHistory).filter(StudentMcqHistory.operator_id == student.id).all()
    answered = [r for r in rows if r.selected_index is not None]
    correct = sum(1 for r in answered if r.is_correct)
    by_skill: Dict[str, Dict[str, int]] = {}
    for r in answered:
        st = by_skill.setdefault(r.skill, {"attempted": 0, "correct": 0})
        st["attempted"] += 1
        if r.is_correct:
            st["correct"] += 1
    skills_rows = db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).all()
    return {
        "total_seen": len(rows),
        "total_answered": len(answered),
        "total_correct": correct,
        "accuracy_pct": round((correct / len(answered)) * 100.0, 1) if answered else 0.0,
        "student_skills": [s.skill_name for s in skills_rows],
        "skill_breakdown": [
            {
                "skill": sk,
                "attempted": v["attempted"],
                "correct": v["correct"],
                "accuracy_pct": round((v["correct"] / v["attempted"]) * 100.0, 1),
            }
            for sk, v in sorted(by_skill.items())
        ],
    }


@router.post("/mcqs/generate", summary="Generate fresh skill-based MCQs guaranteed never to repeat for this student")
def generate_mcq_set(
    body: McqGenerateRequest,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.qa.mcq_engine import generate_unique_mcqs

    profile = _get_or_create_profile(db, student.id)
    skills = [s.skill_name for s in db.query(StudentSkill).filter(StudentSkill.operator_id == student.id).all()]
    latest_resume = db.query(StudentResume).filter(StudentResume.operator_id == student.id).order_by(StudentResume.uploaded_at.desc()).first()
    if latest_resume and latest_resume.extracted_skills:
        for rs in latest_resume.extracted_skills:
            if rs not in skills:
                skills.append(rs)

    seen_keys = {
        r.question_key
        for r in db.query(StudentMcqHistory.question_key).filter(StudentMcqHistory.operator_id == student.id).all()
    }

    mcqs = generate_unique_mcqs(
        student_id=student.id,
        raw_skills=skills,
        career_goal=profile.career_goal,
        seen_keys=seen_keys,
        count=body.count,
        focus_skill=body.focus_skill,
    )

    out_items = []
    for m in mcqs:
        row = StudentMcqHistory(
            operator_id=student.id,
            question_key=m["question_key"],
            skill=m["skill"],
            difficulty=m["difficulty"],
            question_text=m["question"],
            options_json=m["options"],
            correct_index=m["correct_index"],
            explanation=m["explanation"],
            source=m["source"],
        )
        db.add(row)
        db.flush()
        out_items.append({
            "attempt_id": row.id,
            "skill": row.skill,
            "difficulty": row.difficulty,
            "question": row.question_text,
            "options": row.options_json,
            "source": row.source,
        })

    db.commit()
    return {
        "count": len(out_items),
        "focus_skill": body.focus_skill or "Auto (Your Skills)",
        "based_on_skills": skills[:8],
        "previously_seen_excluded": len(seen_keys),
        "questions": out_items,
    }


@router.post("/mcqs/submit", summary="Grade an adaptive MCQ quiz and permanently save results")
def submit_mcq_set(
    body: McqSubmitRequest,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    results = []
    correct_count = 0
    for ans in body.answers:
        row = db.query(StudentMcqHistory).filter(
            StudentMcqHistory.id == ans.attempt_id,
            StudentMcqHistory.operator_id == student.id,
        ).first()
        if not row:
            continue
        row.selected_index = ans.selected_index
        row.is_correct = (ans.selected_index == row.correct_index)
        row.answered_at = now
        if row.is_correct:
            correct_count += 1
        results.append({
            "attempt_id": row.id,
            "skill": row.skill,
            "question": row.question_text,
            "options": row.options_json,
            "selected_index": row.selected_index,
            "correct_index": row.correct_index,
            "is_correct": row.is_correct,
            "explanation": row.explanation,
        })
    db.commit()
    total = len(results)
    return {
        "total": total,
        "correct": correct_count,
        "accuracy_pct": round((correct_count / total) * 100.0, 1) if total else 0.0,
        "results": results,
    }


# ── Student-Owned Goals & Shared Faculty Feedback ────────────────────────────
class StudentGoalCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=180)
    description: Optional[str] = Field(default=None, max_length=1500)
    category: str = Field(default="skill", max_length=40)
    target_date: Optional[datetime] = None
    target_value: Optional[str] = Field(default=None, max_length=80)
    milestones: List[str] = Field(default_factory=list, max_length=15)


class StudentGoalUpdate(BaseModel):
    progress_pct: Optional[float] = Field(default=None, ge=0, le=100)
    status: Optional[str] = Field(
        default=None,
        pattern="^(not_started|in_progress|awaiting_review|delayed)$",
    )
    evidence_text: Optional[str] = Field(default=None, max_length=2000)


class StudentMilestoneCreate(BaseModel):
    title: str = Field(..., min_length=2, max_length=180)


class StudentMilestoneUpdate(BaseModel):
    is_completed: bool


class StudentMentorshipActionUpdate(BaseModel):
    status: str = Field(..., pattern="^(pending|in_progress|completed)$")


@router.get("/goals", summary="List authenticated student's own goals with milestones and shared faculty feedback")
def list_my_goals(student: Operator = Depends(get_current_student), db: Session = Depends(get_db)):
    from app.faculty_models import GoalFeedback, StudentGoal, StudentGoalMilestone

    rows = db.query(StudentGoal).filter(StudentGoal.student_id == student.id).order_by(StudentGoal.updated_at.desc()).all()
    faculty_ids = set()
    all_fb = {}
    for g in rows:
        fb = db.query(GoalFeedback).filter(GoalFeedback.goal_id == g.id).order_by(GoalFeedback.created_at.desc()).all()
        all_fb[g.id] = fb
        for f in fb:
            faculty_ids.add(f.faculty_id)
    fac_map = {
        op.id: (op.full_name or op.username)
        for op in db.query(Operator).filter(Operator.id.in_(faculty_ids)).all()
    } if faculty_ids else {}

    out = []
    for g in rows:
        ms = db.query(StudentGoalMilestone).filter(StudentGoalMilestone.goal_id == g.id).all()
        fb = all_fb[g.id]
        out.append({
            "id": g.id,
            "title": g.title,
            "description": g.description,
            "category": g.category,
            "target_date": g.target_date.isoformat() if g.target_date else None,
            "target_value": g.target_value,
            "progress_pct": g.progress_pct,
            "status": g.status,
            "evidence_text": g.evidence_text,
            "milestones": [
                {
                    "id": m.id,
                    "title": m.title,
                    "is_completed": m.is_completed,
                    "completed_at": m.completed_at.isoformat() if m.completed_at else None,
                }
                for m in ms
            ],
            "feedback": [
                {
                    "id": f.id,
                    "faculty_name": fac_map.get(f.faculty_id, "Faculty Mentor"),
                    "comment": f.comment,
                    "status_after": f.status_after,
                    "verified": f.verified,
                    "created_at": f.created_at.isoformat() if f.created_at else None,
                }
                for f in fb
            ],
        })
    return out


@router.post("/goals", status_code=201, summary="Create a new personal development goal with optional milestones")
def create_my_goal(
    body: StudentGoalCreate,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.faculty_models import StudentGoal, StudentGoalMilestone

    goal = StudentGoal(
        student_id=student.id,
        title=body.title.strip(),
        description=(body.description or "").strip() or None,
        category=body.category.strip().lower(),
        target_date=body.target_date,
        target_value=(body.target_value or "").strip() or None,
        status="not_started",
        progress_pct=0.0,
    )
    db.add(goal)
    db.flush()
    for raw_m in body.milestones:
        title = raw_m.strip()
        if title:
            db.add(StudentGoalMilestone(goal_id=goal.id, title=title[:180], is_completed=False))
    db.commit()
    db.refresh(goal)
    return {"id": goal.id, "title": goal.title, "status": goal.status, "progress_pct": goal.progress_pct}


@router.patch("/goals/{goal_id}", summary="Update progress or submit evidence for student's own goal")
def update_my_goal(
    goal_id: str,
    body: StudentGoalUpdate,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.faculty_models import StudentGoal

    goal = db.query(StudentGoal).filter(StudentGoal.id == goal_id, StudentGoal.student_id == student.id).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found.")
    if body.progress_pct is not None:
        goal.progress_pct = body.progress_pct
    if body.status is not None:
        goal.status = body.status
    if body.evidence_text is not None:
        goal.evidence_text = body.evidence_text.strip() or None
    goal.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": goal.id, "status": goal.status, "progress_pct": goal.progress_pct}


@router.delete("/goals/{goal_id}", summary="Delete student's own unverified goal")
def delete_my_goal(
    goal_id: str,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.faculty_models import StudentGoal

    goal = db.query(StudentGoal).filter(StudentGoal.id == goal_id, StudentGoal.student_id == student.id).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found.")
    if goal.status == "completed":
        raise HTTPException(status_code=400, detail="Verified completed goals cannot be deleted.")
    db.delete(goal)
    db.commit()
    return {"deleted": True, "id": goal_id}


@router.post("/goals/{goal_id}/milestones", status_code=201, summary="Add a milestone to a student goal")
def add_my_goal_milestone(
    goal_id: str,
    body: StudentMilestoneCreate,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.faculty_models import StudentGoal, StudentGoalMilestone

    goal = db.query(StudentGoal).filter(StudentGoal.id == goal_id, StudentGoal.student_id == student.id).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found.")
    ms = StudentGoalMilestone(goal_id=goal.id, title=body.title.strip(), is_completed=False)
    db.add(ms)
    db.flush()
    all_ms = db.query(StudentGoalMilestone).filter(StudentGoalMilestone.goal_id == goal.id).all()
    if all_ms and goal.status != "completed":
        done = sum(1 for m in all_ms if m.is_completed)
        goal.progress_pct = round((done / len(all_ms)) * 100.0, 1)
    goal.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(ms)
    return {"id": ms.id, "title": ms.title, "is_completed": ms.is_completed, "progress_pct": goal.progress_pct}


@router.patch("/goals/{goal_id}/milestones/{milestone_id}", summary="Toggle a goal milestone and auto-update progress")
def toggle_my_goal_milestone(
    goal_id: str,
    milestone_id: str,
    body: StudentMilestoneUpdate,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.faculty_models import StudentGoal, StudentGoalMilestone

    goal = db.query(StudentGoal).filter(StudentGoal.id == goal_id, StudentGoal.student_id == student.id).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found.")
    ms = db.query(StudentGoalMilestone).filter(
        StudentGoalMilestone.id == milestone_id,
        StudentGoalMilestone.goal_id == goal.id,
    ).first()
    if not ms:
        raise HTTPException(status_code=404, detail="Milestone not found.")
    ms.is_completed = body.is_completed
    ms.completed_at = datetime.now(timezone.utc) if body.is_completed else None
    all_ms = db.query(StudentGoalMilestone).filter(StudentGoalMilestone.goal_id == goal.id).all()
    if all_ms:
        done = sum(1 for m in all_ms if m.is_completed)
        goal.progress_pct = round((done / len(all_ms)) * 100.0, 1)
        if goal.status == "not_started" and done > 0:
            goal.status = "in_progress"
    goal.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": ms.id, "is_completed": ms.is_completed, "progress_pct": goal.progress_pct, "goal_status": goal.status}


# ── Student-Facing Smart Mentorship (Private Faculty Notes Strictly Hidden) ──
@router.get("/mentorship", summary="View assigned mentors, scheduled sessions, summaries, and shared action items")
def list_my_mentorship(student: Operator = Depends(get_current_student), db: Session = Depends(get_db)):
    from app.faculty_models import FacultyStudentAssignment, MentorshipAction, MentorshipSession

    assignments = db.query(FacultyStudentAssignment).filter(
        FacultyStudentAssignment.student_id == student.id
    ).all()
    mentor_ids = [a.faculty_id for a in assignments]

    sessions = db.query(MentorshipSession).filter(
        MentorshipSession.student_id == student.id
    ).order_by(MentorshipSession.scheduled_at.desc()).all()

    all_fac_ids = set(mentor_ids) | {s.faculty_id for s in sessions}
    fac_map = {
        op.id: op for op in db.query(Operator).filter(Operator.id.in_(all_fac_ids)).all()
    } if all_fac_ids else {}

    mentors = [
        {
            "id": fid,
            "name": (fac_map[fid].full_name or fac_map[fid].username) if fid in fac_map else "Faculty Mentor",
            "email": fac_map[fid].email if fid in fac_map else None,
            "department": fac_map[fid].department if fid in fac_map else None,
        }
        for fid in mentor_ids
    ]

    session_items = []
    for m in sessions:
        # Strictly exclude private_notes and unshared action items
        actions = db.query(MentorshipAction).filter(
            MentorshipAction.session_id == m.id,
            MentorshipAction.shared_with_student == True,  # noqa: E712
        ).order_by(MentorshipAction.created_at.asc()).all()
        fac = fac_map.get(m.faculty_id)
        session_items.append({
            "id": m.id,
            "faculty_name": (fac.full_name or fac.username) if fac else "Faculty Mentor",
            "scheduled_at": m.scheduled_at.isoformat() if m.scheduled_at else None,
            "agenda": m.agenda,
            "summary": m.summary,
            "next_follow_up_at": m.next_follow_up_at.isoformat() if m.next_follow_up_at else None,
            "status": m.status,
            "actions": [
                {
                    "id": a.id,
                    "action_item": a.action_item,
                    "due_date": a.due_date.isoformat() if a.due_date else None,
                    "status": a.status,
                }
                for a in actions
            ],
        })

    return {"mentors": mentors, "sessions": session_items}


@router.patch("/mentorship/actions/{action_id}", summary="Update status of a shared mentorship action item")
def update_my_mentorship_action(
    action_id: str,
    body: StudentMentorshipActionUpdate,
    student: Operator = Depends(get_current_student),
    db: Session = Depends(get_db),
):
    from app.faculty_models import MentorshipAction

    action = db.query(MentorshipAction).filter(
        MentorshipAction.id == action_id,
        MentorshipAction.student_id == student.id,
        MentorshipAction.shared_with_student == True,  # noqa: E712
    ).first()
    if not action:
        raise HTTPException(status_code=404, detail="Shared mentorship action item not found.")
    action.status = body.status
    db.commit()
    return {"id": action.id, "status": action.status}
