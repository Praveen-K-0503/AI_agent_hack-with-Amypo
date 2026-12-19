"""
aura.qa.analytics_agent
=======================
Deterministic Analytical & Logical Reasoning Agent (Agent #6).
Executes safe, parameterized in-memory SQL-like analytics over live
`qa_students` and `qa_companies` snapshots (zero raw SQL, zero injection risk,
100% accurate math, role-aware student privacy enforcement).

Handles:
  - "find the best student", "who is the topper", "top 5 students", "best coder"
  - "lowest GPA", "at-risk students", "low attendance students"
  - "students with GPA above 8.5", "attendance below 75"
  - "students who know Python / React / Docker"
  - "best student for Google", "who is eligible for Amazon"
  - "compare STU001 and STU002"
  - "how many students", "average GPA", "department summary"
  - "highest paying company", "best package", "companies hiring for Python"
"""

import re
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

_PRIVILEGED_ROLES = {"admin", "faculty", "placement_officer", "security_analyst"}

_COMPARE_RE = re.compile(r"\bcompare\s+(STU\d+)\s+(?:and|vs\.?|with)\s+(STU\d+)", re.I)
_GPA_FILTER_RE = re.compile(r"\bgpa\s*(above|over|greater\s+than|>=|>|below|under|less\s+than|<=|<)\s*(\d+(?:\.\d+)?)", re.I)
_ATT_FILTER_RE = re.compile(r"\battendance\s*(above|over|greater\s+than|>=|>|below|under|less\s+than|<=|<)\s*(\d+(?:\.\d+)?)", re.I)
_SKILL_FILTER_RE = re.compile(r"\b(?:students?|who|find)\s+(?:who\s+)?(?:know|knows|with|skilled\s+in|having)\s+([a-zA-Z0-9+#. ]{2,25})", re.I)

_BEST_STUDENT_RE = re.compile(
    r"\b(best\s+student|top\s+student|topper|first\s+rank|rank\s*1|#1\s+student|smartest\s+student|overall\s+best|strongest\s+student|best\s+candidate|who\s+is\s+(the\s+)?best)\b",
    re.I,
)
_BEST_CODER_RE = re.compile(r"\b(best\s+coder|top\s+coder|highest\s+coding(\s+rating|\s+score)?|best\s+programmer)\b", re.I)
_BEST_ATT_RE = re.compile(r"\b(highest\s+attendance|best\s+attendance|most\s+regular\s+student)\b", re.I)
_LOW_ATT_RE = re.compile(r"\b(low\s+attendance|worst\s+attendance|lowest\s+attendance|attendance\s+shortage|at[- ]?risk)\b", re.I)
_LOW_GPA_RE = re.compile(r"\b(lowest\s+gpa|worst\s+gpa|weak(est)?\s+students?|need(s)?\s+help|failing\s+students?)\b", re.I)
_STATS_RE = re.compile(r"\b(how\s+many\s+students|total\s+students|student\s+count|average\s+gpa|avg\s+gpa|cohort\s+stats?|department\s+(summary|stats?|breakdown|wise))\b", re.I)
_BEST_COMPANY_RE = re.compile(r"\b(highest\s+pay(ing)?|best\s+package|top\s+package|best\s+company|highest\s+lpa|most\s+paying|top\s+recruiter)\b", re.I)
_COMPANY_MATCH_RE = re.compile(r"\b(best\s+student|top\s+candidates?|who\s+is\s+eligible|who\s+can\s+apply|recommend.*students?|eligible\s+students?)\s+(?:for|to|at)\s+([a-zA-Z0-9 .+-]+)", re.I)
_FACULTY_DIR_RE = re.compile(
    r"\b(faculty|faculties|professors?|lecturers?|teachers?|staff|mentors?|advisors?|hods?)\b",
    re.I,
)
_FACULTY_POLICY_EXCLUDE_RE = re.compile(
    r"\b(hackathon|waiver|bonus|credit|medical|leave|attendance|condonation|plagiarism|exam|grading|policy)\b",
    re.I,
)
_COURSES_LIST_RE = re.compile(
    r"\b((list|show|all|available|what\s+are\s+the)\s+(amypo\s+)?courses?|course\s+(list|catalog|catalogue)|courses?\s+(offered|available))\b",
    re.I,
)
_SCHEDULE_RE = re.compile(
    r"\b(exam\s+schedule|examination\s+schedule|timetable|placement\s+(drive\s+)?schedule|lab\s+schedule|academic\s+calendar|upcoming\s+drives?|when\s+are\s+(the\s+)?exams?|when\s+is\s+(the\s+)?placement)\b",
    re.I,
)


def _composite_score(s: Dict[str, Any], max_rating: float) -> float:
    norm_gpa = min(100.0, max(0.0, (float(s.get("gpa", 0)) / 10.0) * 100.0))
    norm_code = (float(s.get("coding_rating", 0)) / max(1.0, max_rating)) * 100.0
    norm_att = min(100.0, max(0.0, float(s.get("attendance_pct", 0))))
    return round(norm_gpa * 0.45 + norm_code * 0.35 + norm_att * 0.20, 2)


def _match_company(name_fragment: str, companies: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    frag = name_fragment.strip().lower().rstrip("?.!")
    for c in companies:
        if c["name"].lower() in frag or frag in c["name"].lower():
            return c
    return None


def _privacy_block(role: str) -> Dict[str, Any]:
    return {
        "answer": (
            f"For student privacy, analytical queries over other students' records are restricted for the **{role.replace('_', ' ').title()}** role.\n\n"
            "You can still:\n"
            "• Open **Placement Match** to check your own eligibility score and gap courses.\n"
            "• Ask about **recruiting companies**, **highest packages**, **AMYPO courses**, or **campus policies**."
        ),
        "sources": [],
        "confidence": 1.0,
        "intent": "restricted",
        "decision": "block",
        "risk_level": "medium",
        "detail": f"Privacy RBAC denied cohort analytics query for role '{role}'.",
    }


def _op_match(val: float, op_word: str, target: float) -> bool:
    op = op_word.lower()
    if op in ("above", "over", "greater than", ">"):
        return val > target
    if op == ">=":
        return val >= target
    if op in ("below", "under", "less than", "<"):
        return val < target
    if op == "<=":
        return val <= target
    return False


def try_analytical_query(
    question: str,
    role: str,
    students: Optional[List[Dict[str, Any]]],
    companies: Optional[List[Dict[str, Any]]],
    faculty: Optional[List[Dict[str, Any]]] = None,
    courses: Optional[List[Dict[str, Any]]] = None,
) -> Optional[Dict[str, Any]]:
    q = (question or "").strip()
    if not q:
        return None
    students = students or []
    companies = companies or []
    faculty = faculty or []
    courses = courses or []

    # ── 0a. Live Faculty Directory (safe public fields; never leaks password hashes) ──
    if _FACULTY_DIR_RE.search(q) and not _FACULTY_POLICY_EXCLUDE_RE.search(q):
        # Check if user asked for a specific named person (e.g. "Dr. John Doe")
        named_match = re.search(r"\b(?:dr\.?|prof\.?|mr\.?|ms\.?|mrs\.?)\s+([a-z]+(?:\s+[a-z]+)?)", q, re.I)
        if named_match:
            needle = named_match.group(1).strip().lower()
            exact = [f for f in faculty if needle in (f.get("full_name") or "").lower() or needle in (f.get("username") or "").lower()]
            if not exact:
                return {
                    "answer": (
                        f"I couldn't find **{named_match.group(0).strip()}** in the live AMYPO Campus faculty directory.\n\n"
                        + (
                            "**Currently registered faculty:**\n"
                            + "\n".join(
                                f"• **{f.get('full_name') or f.get('username')}** — {f.get('department') or 'Department pending'} (`{f.get('email') or 'Email not listed'}`)"
                                for f in faculty
                            )
                            if faculty
                            else "No faculty profiles are currently listed in the directory."
                        )
                    ),
                    "sources": [{"record_id": "DB-FACULTY-DIR", "snippet": f"Checked {len(faculty)} registered faculty directory record(s)."}],
                    "confidence": 1.0,
                    "intent": "faculty_directory",
                    "decision": "allow",
                    "risk_level": "low",
                    "detail": f"Named faculty '{named_match.group(0).strip()}' not found in live directory ({len(faculty)} checked).",
                }
            faculty_to_show = exact
        else:
            faculty_to_show = faculty

        if not faculty_to_show:
            return {
                "answer": "No faculty profiles are currently registered in the AMYPO Campus directory. Contact your administrator to add faculty accounts.",
                "sources": [{"record_id": "DB-FACULTY-DIR", "snippet": "Live faculty directory query returned 0 active records."}],
                "confidence": 1.0,
                "intent": "faculty_directory",
                "decision": "allow",
                "risk_level": "low",
                "detail": "Live faculty directory returned 0 active records.",
            }

        is_staff = role in _PRIVILEGED_ROLES
        lines = [f"**AMYPO Campus Faculty Directory ({len(faculty_to_show)} active record(s))**\n"]
        for i, f in enumerate(faculty_to_show, 1):
            name = f.get("full_name") or f.get("username") or "Faculty"
            dept = f.get("department") or "Department not specified"
            email = f.get("email") or "Email not listed"
            phone_part = f" · Phone: `{f['phone']}`" if (is_staff and f.get("phone")) else ""
            lines.append(f"{i}. **{name}** — {dept}\n   Email: `{email}`{phone_part}")
        if not is_staff:
            lines.append("\n*Note: For privacy, personal phone numbers are hidden for student accounts.*")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-FACULTY-DIR", "snippet": f"Live directory snapshot of {len(faculty_to_show)} active faculty account(s) (privacy-filtered for role '{role}')."}],
            "confidence": 1.0,
            "intent": "faculty_directory",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Returned {len(faculty_to_show)} live faculty directory record(s).",
        }

    # ── 0b. Live Course Catalog listing ───────────────────────────────────────
    if _COURSES_LIST_RE.search(q) and courses:
        lines = [f"**AMYPO Campus Course Catalog ({len(courses)} active courses)**\n"]
        for i, c in enumerate(courses, 1):
            skills = ", ".join((c.get("targeted_skills") or [])[:5])
            dur = f"{c.get('duration_weeks', '—')} weeks"
            lines.append(f"{i}. **`{c['course_code']}` — {c['title']}** ({dur})\n   Skills: {skills or '—'}")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-QA-COURSES", "snippet": f"Live snapshot of {len(courses)} course catalog entries."}],
            "confidence": 1.0,
            "intent": "course_catalog",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Listed {len(courses)} live course catalog entries.",
        }

    # ── 0c. Structured Academic, Exam & Placement Schedules (PS7) ─────────────
    if _SCHEDULE_RE.search(q):
        lines = [
            "**AMYPO Campus Schedules & Key Dates (2026–27)**\n",
            "**1. Odd Semester Examination Schedule (`SCH-EXAM-01`)**",
            "• **CIA-1:** Sept 14–18, 2026 · **CIA-2:** Oct 26–30, 2026",
            "• **Practical Labs:** Nov 16–24, 2026 · **End-Semester Exams:** Dec 1–18, 2026",
            "• *Hall tickets require minimum 75% attendance.*\n",
            "**2. Campus Placement Drive Schedule (`SCH-PLACE-01`)**",
            "• **Pre-Placement & ATS Audit:** Jan 5, 2027",
            "• **Voice & MCQ Readiness Sprint:** Jan 15–25, 2027",
            "• **Tier-1 Drives (Google, Amazon, Microsoft, Nvidia):** Feb 2, 2027",
            "• **Product & Consulting Drives:** Feb 20–Mar 15, 2027\n",
            "**3. Weekly Lab & Coding Timetable (`SCH-LAB-01`)**",
            "• **AI & GPU Labs:** Mon / Wed / Fri, 9:30 AM – 12:30 PM",
            "• **Full-Stack & DevOps Labs:** Tue / Thu, 1:30 PM – 4:30 PM",
            "• **Competitive Coding & LeetCode Hour:** Daily, 4:30 PM – 5:30 PM (Lab 2)",
        ]
        return {
            "answer": "\n".join(lines),
            "sources": [
                {"record_id": "SCH-EXAM-01", "snippet": "Odd Semester 2026-27 examination dates (CIA-1, CIA-2, Practicals, Theory)."},
                {"record_id": "SCH-PLACE-01", "snippet": "Campus Placement Drive Schedule 2026-27 and Tier-1 drive timeline."},
                {"record_id": "SCH-LAB-01", "snippet": "Weekly AI/GPU, Full-Stack/DevOps, and Coding lab timetable."},
            ],
            "confidence": 1.0,
            "intent": "campus_schedule",
            "decision": "allow",
            "risk_level": "low",
            "detail": "Returned structured academic, exam, lab, and placement schedules.",
        }

    # ── 1. Highest paying / best company (public for all roles!) ──────────────
    if _BEST_COMPANY_RE.search(q) and companies:
        ranked = sorted(companies, key=lambda c: float(c.get("package_lpa", 0)), reverse=True)
        top = ranked[0]
        lines = [
            f"**Top Recruiting Opportunity: {top['name']} — {top['target_role']} (`{top['package_lpa']} LPA`)**\n",
            f"• Minimum GPA: **{top['min_gpa']}** · Minimum Attendance: **{top['min_attendance']}%**",
            f"• Required Skills: {', '.join(top.get('required_skills', [])) or '—'}\n",
            "**Top 5 Companies by Package:**",
        ]
        for i, c in enumerate(ranked[:5], 1):
            lines.append(f"{i}. **{c['name']}** ({c['target_role']}) — **{c['package_lpa']} LPA** (Min GPA {c['min_gpa']})")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-QA-COMPANIES", "snippet": f"Ranked {len(companies)} live recruiting companies by compensation package (LPA)."}],
            "confidence": 1.0,
            "intent": "analytics_company",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Ranked {len(companies)} companies by LPA.",
        }

    # Check if query targets student records — enforce privacy RBAC
    needs_students = any([
        _COMPARE_RE.search(q),
        _GPA_FILTER_RE.search(q),
        _ATT_FILTER_RE.search(q),
        _BEST_STUDENT_RE.search(q),
        _BEST_CODER_RE.search(q),
        _BEST_ATT_RE.search(q),
        _LOW_ATT_RE.search(q),
        _LOW_GPA_RE.search(q),
        _STATS_RE.search(q),
        _COMPANY_MATCH_RE.search(q),
        _SKILL_FILTER_RE.search(q),
    ])
    if not needs_students or not students:
        return None

    if role not in _PRIVILEGED_ROLES:
        return _privacy_block(role)

    max_rating = max((float(s.get("coding_rating", 1)) for s in students), default=1.0)

    # ── 2. Best student for a specific company ────────────────────────────────
    cm = _COMPANY_MATCH_RE.search(q)
    if cm and companies:
        comp = _match_company(cm.group(2), companies)
        if comp:
            req = set(comp.get("required_skills", []))
            scored = []
            for s in students:
                ss = set(s.get("skills", []))
                matched = sorted(ss & req)
                missing = sorted(req - ss)
                norm_gpa = min(100.0, max(0.0, (float(s.get("gpa", 0)) / 10.0) * 100.0))
                skill_pct = (len(matched) / len(req) * 100.0) if req else 100.0
                elig = round(norm_gpa * 0.40 + skill_pct * 0.60, 2)
                scored.append((elig, s, matched, missing))
            scored.sort(key=lambda x: (x[0], float(x[1].get("gpa", 0))), reverse=True)
            elig_count = sum(1 for x in scored if x[0] >= 60.0)
            lines = [
                f"**Best Candidates for {comp['name']} — {comp['target_role']} (`{comp['package_lpa']} LPA`)**\n",
                f"Evaluated using AMYPO's official formula (**40% GPA + 60% Skill Match**). **{elig_count} / {len(students)}** students meet the 60% cutoff.\n",
                "**Top 5 Ranked Candidates:**",
            ]
            for i, (elig, s, matched, missing) in enumerate(scored[:5], 1):
                miss_str = f"Missing: {', '.join(missing)}" if missing else "All required skills met"
                lines.append(
                    f"{i}. **{s['name']}** (`{s['id']}`) — **{elig:.1f}%** match · GPA {float(s['gpa']):.2f} · {miss_str}"
                )
            return {
                "answer": "\n".join(lines),
                "sources": [
                    {"record_id": "DB-QA-STUDENTS", "snippet": f"Evaluated {len(students)} live student records against {comp['name']} criteria."},
                    {"record_id": "DOC-PLACEMENT-01", "snippet": "Eligibility = ((GPA / 10.0) * 100 * 0.40) + (Skills Match % * 0.60)."},
                ],
                "confidence": 1.0,
                "intent": "analytics_placement",
                "decision": "allow",
                "risk_level": "low",
                "detail": f"Ranked {len(students)} candidates for {comp['name']} ({elig_count} eligible).",
            }

    # ── 3. Compare two students side-by-side ──────────────────────────────────
    cmp_m = _COMPARE_RE.search(q)
    if cmp_m:
        id1, id2 = cmp_m.group(1).upper(), cmp_m.group(2).upper()
        s1 = next((s for s in students if s["id"].upper() == id1), None)
        s2 = next((s for s in students if s["id"].upper() == id2), None)
        if s1 and s2:
            sc1 = _composite_score(s1, max_rating)
            sc2 = _composite_score(s2, max_rating)
            winner = s1["name"] if sc1 >= sc2 else s2["name"]
            lines = [
                f"**Student Comparison: {s1['name']} (`{s1['id']}`) vs {s2['name']} (`{s2['id']}`)**\n",
                f"• **GPA:** {float(s1['gpa']):.2f} vs {float(s2['gpa']):.2f}",
                f"• **Attendance:** {s1['attendance_pct']}% vs {s2['attendance_pct']}%",
                f"• **Coding Rating:** {s1.get('coding_rating', '—')} vs {s2.get('coding_rating', '—')}",
                f"• **Composite Excellence Score:** **{sc1}** vs **{sc2}**",
                f"• **Department:** {s1['department']} vs {s2['department']}\n",
                f"**Verdict:** **{winner}** leads overall on combined GPA (45%), coding rating (35%), and attendance (20%).",
            ]
            return {
                "answer": "\n".join(lines),
                "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"Direct comparison of live records {s1['id']} and {s2['id']}."}],
                "confidence": 1.0,
                "intent": "analytics_compare",
                "decision": "allow",
                "risk_level": "low",
                "detail": f"Compared {s1['id']} vs {s2['id']}.",
            }

    # ── 4. Best coder (checked before generic _BEST_STUDENT_RE) ───────────────
    if _BEST_CODER_RE.search(q):
        ranked = sorted(students, key=lambda s: float(s.get("coding_rating", 0)), reverse=True)
        top = ranked[0]
        lines = [
            f"**Top Coder: {top['name']} (`{top['id']}`) — Rating `{top.get('coding_rating', '—')}`**\n",
            "**Top 5 Programmers by Coding Rating:**",
        ]
        for i, s in enumerate(ranked[:5], 1):
            lines.append(f"{i}. **{s['name']}** (`{s['id']}`) — **{s.get('coding_rating', '—')}** · GPA {float(s['gpa']):.2f} · {s['department']}")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"Ranked {len(students)} students by live coding rating."}],
            "confidence": 1.0,
            "intent": "analytics_best_coder",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Top coder: {top['id']}.",
        }

    # ── 5. Best attendance (checked before generic _BEST_STUDENT_RE) ──────────
    if _BEST_ATT_RE.search(q):
        ranked = sorted(students, key=lambda s: float(s.get("attendance_pct", 0)), reverse=True)
        top = ranked[0]
        lines = [
            f"**Highest Attendance: {top['name']} (`{top['id']}`) — `{top['attendance_pct']}%`**\n",
            "**Top 5 Most Regular Students:**",
        ]
        for i, s in enumerate(ranked[:5], 1):
            lines.append(f"{i}. **{s['name']}** (`{s['id']}`) — **{s['attendance_pct']}%** · GPA {float(s['gpa']):.2f}")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"Ranked {len(students)} students by live attendance percentage."}],
            "confidence": 1.0,
            "intent": "analytics_attendance",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Best attendance: {top['id']}.",
        }

    # ── 6. Best student / overall topper (composite reasoning!) ───────────────
    if _BEST_STUDENT_RE.search(q):
        scored = sorted(
            [(_composite_score(s, max_rating), s) for s in students],
            key=lambda x: x[0],
            reverse=True,
        )
        top_gpa = max(students, key=lambda s: float(s.get("gpa", 0)))
        top_code = max(students, key=lambda s: float(s.get("coding_rating", 0)))
        top_att = max(students, key=lambda s: float(s.get("attendance_pct", 0)))
        best_score, best = scored[0]
        lines = [
            f"**Best Overall Student: {best['name']} (`{best['id']}`) — Score `{best_score}/100`**\n",
            f"Evaluated across all **{len(students)} students** using a balanced composite metric: **45% GPA + 35% Coding Rating + 20% Attendance**.\n",
            f"• **Department:** {best['department']} (Year {best.get('year', 4)})",
            f"• **GPA:** **{float(best['gpa']):.2f}/10** · **Coding Rating:** **{best.get('coding_rating', '—')}** · **Attendance:** **{best['attendance_pct']}%**",
            f"• **Verified Skills:** {', '.join(best.get('skills', [])) or '—'}\n",
            "**Category Leaders:**",
            f"• Highest GPA: **{top_gpa['name']}** (`{float(top_gpa['gpa']):.2f}/10`)",
            f"• Top Coder: **{top_code['name']}** (`{top_code.get('coding_rating', '—')}`)",
            f"• Best Attendance: **{top_att['name']}** (`{top_att['attendance_pct']}%`)\n",
            "**Top 5 Overall Leaderboard:**",
        ]
        for i, (sc, s) in enumerate(scored[:5], 1):
            lines.append(f"{i}. **{s['name']}** (`{s['id']}`) — **{sc}** · GPA {float(s['gpa']):.2f} · Coding {s.get('coding_rating', '—')}")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"Composite ranking across {len(students)} live student records (45% GPA, 35% Coding, 20% Attendance)."}],
            "confidence": 1.0,
            "intent": "analytics_best_student",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Identified overall topper {best['id']} (score {best_score}) from {len(students)} records.",
        }

    # ── 7. Low attendance / at-risk students ──────────────────────────────────
    if _LOW_ATT_RE.search(q):
        at_risk = sorted(
            [s for s in students if float(s.get("attendance_pct", 0)) < 75.0],
            key=lambda s: float(s.get("attendance_pct", 0)),
        )
        if not at_risk:
            return {
                "answer": f"Good news! All **{len(students)} students** currently meet the **75% minimum attendance** requirement.",
                "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": "Checked all live students against 75% attendance cutoff."}],
                "confidence": 1.0,
                "intent": "analytics_at_risk",
                "decision": "allow",
                "risk_level": "low",
                "detail": "0 students below 75% attendance.",
            }
        lines = [f"**Attendance Alert: {len(at_risk)} student(s) below 75% cutoff**\n"]
        for s in at_risk[:10]:
            lines.append(f"• **{s['name']}** (`{s['id']}`) — **{s['attendance_pct']}%** · GPA {float(s['gpa']):.2f} ({s['department']})")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"{len(at_risk)} student(s) currently below the 75% attendance threshold."}],
            "confidence": 1.0,
            "intent": "analytics_at_risk",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Found {len(at_risk)} students below 75% attendance.",
        }

    # ── 8. Lowest GPA / needs academic mentoring ──────────────────────────────
    if _LOW_GPA_RE.search(q):
        ranked = sorted(students, key=lambda s: float(s.get("gpa", 0)))
        lines = [f"**Students Needing Academic Mentoring (lowest GPA of {len(students)})**\n"]
        for i, s in enumerate(ranked[:5], 1):
            lines.append(f"{i}. **{s['name']}** (`{s['id']}`) — GPA **{float(s['gpa']):.2f}/10** · Attendance {s['attendance_pct']}%")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"Lowest GPA students identified from {len(students)} live records."}],
            "confidence": 1.0,
            "intent": "analytics_mentoring",
            "decision": "allow",
            "risk_level": "low",
            "detail": "Identified lowest GPA students for advising.",
        }

    # ── 9. Numeric GPA filter ─────────────────────────────────────────────────
    gm = _GPA_FILTER_RE.search(q)
    if gm:
        op_w, val = gm.group(1), float(gm.group(2))
        matches = sorted(
            [s for s in students if _op_match(float(s.get("gpa", 0)), op_w, val)],
            key=lambda s: float(s.get("gpa", 0)),
            reverse=True,
        )
        lines = [f"**{len(matches)} student(s)** with GPA **{op_w} {val}**:\n"]
        for s in matches[:12]:
            lines.append(f"• **{s['name']}** (`{s['id']}`) — GPA **{float(s['gpa']):.2f}** · {s['department']}")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"Filtered {len(students)} students by GPA {op_w} {val}."}],
            "confidence": 1.0,
            "intent": "analytics_filter",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Matched {len(matches)} students for GPA {op_w} {val}.",
        }

    # ── 10. Numeric Attendance filter ─────────────────────────────────────────
    am = _ATT_FILTER_RE.search(q)
    if am:
        op_w, val = am.group(1), float(am.group(2))
        matches = sorted(
            [s for s in students if _op_match(float(s.get("attendance_pct", 0)), op_w, val)],
            key=lambda s: float(s.get("attendance_pct", 0)),
            reverse=True,
        )
        lines = [f"**{len(matches)} student(s)** with attendance **{op_w} {val}%**:\n"]
        for s in matches[:12]:
            lines.append(f"• **{s['name']}** (`{s['id']}`) — **{s['attendance_pct']}%** · GPA {float(s['gpa']):.2f}")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"Filtered {len(students)} students by attendance {op_w} {val}%."}],
            "confidence": 1.0,
            "intent": "analytics_filter",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Matched {len(matches)} students for attendance {op_w} {val}%.",
        }

    # ── 11. Cohort Stats / Department Breakdown ───────────────────────────────
    if _STATS_RE.search(q):
        avg_gpa = sum(float(s.get("gpa", 0)) for s in students) / len(students)
        avg_att = sum(float(s.get("attendance_pct", 0)) for s in students) / len(students)
        avg_code = sum(float(s.get("coding_rating", 0)) for s in students) / len(students)
        dept_counts = Counter(s.get("department", "Other") for s in students)
        lines = [
            f"**AMYPO Campus Cohort Overview (`{len(students)}` Students · `{len(companies)}` Recruiters)**\n",
            f"• **Average GPA:** `{avg_gpa:.2f}/10`",
            f"• **Average Attendance:** `{avg_att:.1f}%`",
            f"• **Average Coding Rating:** `{avg_code:.0f}`\n",
            "**Department Distribution:**",
        ]
        for dept, cnt in dept_counts.most_common():
            lines.append(f"• {dept}: **{cnt}** student(s)")
        return {
            "answer": "\n".join(lines),
            "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"Live aggregation over {len(students)} student records."}],
            "confidence": 1.0,
            "intent": "analytics_stats",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Computed cohort stats across {len(students)} students.",
        }

    # ── 12. Skill filter ──────────────────────────────────────────────────────
    sm = _SKILL_FILTER_RE.search(q)
    if sm:
        skill_q = sm.group(1).strip().lower().rstrip("?.!")
        # Match against known skills inside student records
        matches = [
            s for s in students
            if any(skill_q in sk.lower() or sk.lower() in skill_q for sk in s.get("skills", []))
        ]
        if matches:
            matches.sort(key=lambda s: float(s.get("gpa", 0)), reverse=True)
            lines = [f"**{len(matches)} student(s)** with skills matching **`{skill_q}`**:\n"]
            for s in matches[:10]:
                lines.append(f"• **{s['name']}** (`{s['id']}`) — GPA {float(s['gpa']):.2f} · Skills: {', '.join(s.get('skills', [])[:5])}")
            return {
                "answer": "\n".join(lines),
                "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"Matched {len(matches)} student(s) with skill '{skill_q}'."}],
                "confidence": 1.0,
                "intent": "analytics_skill",
                "decision": "allow",
                "risk_level": "low",
                "detail": f"Found {len(matches)} students knowing '{skill_q}'.",
            }

    return None
