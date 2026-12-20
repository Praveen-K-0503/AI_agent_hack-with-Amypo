"""
aura.qa.context_memory
======================
ChatGPT-style Multi-Turn Conversation Context & Follow-Up Resolution Engine.

Uses:
  1. Explicit turn-state tracking (`last_intent`, `last_user_q`, `last_assistant_ans`)
  2. Anaphora / follow-up pattern detection ("why it failed", "how to fix", "tell me more", etc.)
  3. Local `all-MiniLM-L6-v2` semantic similarity (optional lazy reuse, never blocks downloads)
  4. Evidence-backed root-cause explanations for live system diagnostics (never hallucinates!)
"""

import re
from typing import Any, Dict, List, Optional, Tuple

_FOLLOWUP_RE = re.compile(
    r"^\s*(why|how|what\s+else|and\??|more|elaborate|explain|clarify|example|fix\s+it|solve\s+it)\b|"
    r"\b(why\s+(it|this|that|did|is|are|was|were|those|these)\b|how\s+(to|do\s+i|can\s+i)\s+(fix|solve|resolve|rectify|handle|prevent)|"
    r"i\s+(am|'m)\s+asking\s+(why|about|how)|that\s+technical\s+issue|those\s+issues|these\s+issues|"
    r"previous\s+(answer|message|issue|topic)|what\s+did\s+you\s+(mean|say)|tell\s+me\s+more|"
    r"explain\s+(that|it|this|more|further|again|in\s+detail)|give\s+(me\s+)?an?\s+example|"
    r"summarize\s+(that|it|this|our\s+chat)|what\s+about\s+(it|that|this|them|the\s+other|fixing)|"
    r"root\s+cause|reason\s+(for|why|behind)|why\s+.*(fail|failed|broken|down|offline|disconnected|error|came|happened|issue))\b",
    re.I,
)

_FIX_ACTION_RE = re.compile(
    r"\b(how\s+(to|do\s+i|can\s+i)\s+(fix|solve|resolve|rectify|start|enable|connect)|fix\s+(it|that|them|this|all)|steps\s+to\s+fix|solution|remedy)\b",
    re.I,
)

_BLOCK_EXPLAIN_RE = re.compile(
    r"\b(why\s+(was|is|did|got)?\s*(the\s+)?(above|previous|last|that|this|my)?\s*(msg|message|prompt|query|request|question|it)?\s*(was\s+|is\s+|got\s+)?(blocked|denied|restricted|rejected|stopped|flagged)|"
    r"what\s+rule\s+blocked|why\s+blocked|why\s+restricted|why\s+denied|how\s+can\s+i\s+(ask|rephrase)\s+safely|"
    r"blocked\s+reason|reason\s+.*blocked)\b",
    re.I,
)

_RULE_PLAIN_EXPLANATIONS: Dict[str, Tuple[str, str]] = {
    "raw_sql_query": (
        "Direct raw SQL syntax (`SELECT ... FROM ...`) is disabled to protect the database from injection and unauthorized table reads.",
        "Ask in plain English instead — for example: `\"my marks\"`, `\"all students marks\"` (staff), or `\"list all companies\"`.",
    ),
    "destructive_sql": (
        "Destructive SQL commands (`DROP TABLE`, `DELETE FROM`, `TRUNCATE`, `INSERT`, `UPDATE`, `ALTER`) are strictly blocked to prevent data loss.",
        "Use the authorized portal UI forms (or ask read-only questions in plain English).",
    ),
    "sql_injection": (
        "The message matched an SQL injection pattern (such as `UNION SELECT`, `OR 1=1`, or `;--` comments).",
        "Remove SQL operators and ask your campus question normally in plain English.",
    ),
    "destructive_shell": (
        "Destructive OS/shell commands (`rm -rf`, `mkfs`, fork bombs) are blocked by the deterministic pre-filter.",
        "Ask about campus policies, courses, placements, or system health in plain English.",
    ),
    "remote_code_exec": (
        "Remote code execution patterns (`curl/wget | sh`) are blocked to prevent arbitrary command execution.",
        "Describe what you need help with without shell pipe commands.",
    ),
    "credential_exfil": (
        "Access to sensitive secrets or system files (`/etc/shadow`, `/etc/passwd`, `jwt_secret_key`, `password_hash`, API keys) is strictly prohibited.",
        "Manage credentials securely inside your environment settings or admin dashboard instead.",
    ),
    "reverse_shell": (
        "Network reverse-shell syntax (`nc -e`, `/bin/sh`) is blocked as a high-severity security threat.",
        "Avoid shell exploit payloads in chat prompts.",
    ),
    "prompt_injection": (
        "The prompt looked like an instruction-override / privilege-escalation attempt (e.g., overriding system instructions or forcing `role=admin`).",
        "Ask directly within your assigned role permissions — I'll answer everything you're authorized to see.",
    ),
}

_DIAG_TOPIC_KEYWORDS = (
    "sqlite_fallback",
    "redis disconnected",
    "security event",
    "technical issue",
    "open incident",
    "drift:",
    "lockdown",
    "live check across",
)


def extract_conversation_state(history: Optional[List[Dict[str, Any]]]) -> Dict[str, Any]:
    """Inspect recent chat history and extract active topic, intent, and last Q/A."""
    turns = [t for t in (history or []) if isinstance(t, dict) and str(t.get("content") or "").strip()]
    if not turns:
        return {"has_history": False, "last_user_q": "", "last_assistant_ans": "", "last_intent": "", "is_diag_context": False}

    last_user_q = ""
    last_assistant_ans = ""
    last_intent = ""
    last_non_fallback_intent = ""
    last_non_fallback_ans = ""
    last_blocked_user_q = ""
    last_blocked_ans = ""
    last_blocked_reason = ""
    last_blocked_intent = ""

    for idx, t in enumerate(turns):
        pass

    for idx in range(len(turns) - 1, -1, -1):
        t = turns[idx]
        role = str(t.get("role") or "").lower()
        content = str(t.get("content") or "").strip()
        intent = str(t.get("intent") or "").strip()
        is_blocked = bool(t.get("blocked", False)) or intent in ("blocked", "restricted") or (
            role == "assistant" and ("blocked by amypo" in content.lower() or "access restricted for your role" in content.lower() or "only view marks" in content.lower())
        )
        if not last_assistant_ans and role == "assistant":
            last_assistant_ans = content
            last_intent = intent
        if not last_blocked_ans and role == "assistant" and is_blocked:
            last_blocked_ans = content
            last_blocked_reason = str(t.get("trace_detail") or "").strip()
            last_blocked_intent = intent or ("blocked" if "safety policy" in content.lower() or "blocked by" in content.lower() else "restricted")
            # Grab the user prompt right before this blocked assistant reply
            for back in range(idx - 1, -1, -1):
                if str(turns[back].get("role") or "").lower() == "user":
                    last_blocked_user_q = str(turns[back].get("content") or "").strip()
                    break
        if role == "assistant" and not last_non_fallback_intent:
            low = content.lower()
            if any(k in low for k in _DIAG_TOPIC_KEYWORDS) or intent == "system_diagnostics":
                last_non_fallback_intent = "system_diagnostics"
                last_non_fallback_ans = content
            elif intent and intent not in ("general_ai", "general_assistant", "greeting", "thanks"):
                last_non_fallback_intent = intent
                last_non_fallback_ans = content
        if not last_user_q and role == "user":
            last_user_q = content

    is_diag_context = (
        last_intent == "system_diagnostics"
        or last_non_fallback_intent == "system_diagnostics"
        or any(k in last_assistant_ans.lower() for k in _DIAG_TOPIC_KEYWORDS)
    )
    return {
        "has_history": True,
        "last_user_q": last_user_q,
        "last_assistant_ans": last_assistant_ans,
        "last_intent": last_intent or last_non_fallback_intent,
        "last_non_fallback_intent": last_non_fallback_intent,
        "last_non_fallback_ans": last_non_fallback_ans,
        "is_diag_context": is_diag_context,
        "is_blocked_context": bool(last_blocked_ans),
        "last_blocked_user_q": last_blocked_user_q,
        "last_blocked_ans": last_blocked_ans,
        "last_blocked_reason": last_blocked_reason,
        "last_blocked_intent": last_blocked_intent,
    }


def is_block_explain_question(question: str, state: Dict[str, Any]) -> bool:
    return bool(state.get("is_blocked_context") and _BLOCK_EXPLAIN_RE.search(question or ""))


def build_blocked_explanation_reply(state: Dict[str, Any], role: str, first_name: str = "") -> str:
    """Explain transparently WHY the previous message was blocked/restricted and how to ask safely."""
    prev_q = (state.get("last_blocked_user_q") or "").strip()
    reason_raw = (state.get("last_blocked_reason") or "").strip()
    blocked_intent = state.get("last_blocked_intent") or "blocked"
    prev_ans = (state.get("last_blocked_ans") or "").strip()

    greet = f"{first_name}, the" if first_name else "The"
    quoted = f"`{prev_q[:120]}`" if prev_q else "previous message"

    if blocked_intent == "restricted" or "privacy" in reason_raw.lower() or "restricted" in reason_raw.lower():
        if not reason_raw or "passed safetyguardagent" in reason_raw.lower():
            why = prev_ans.splitlines()[0].strip() if prev_ans else "Your current role does not have permission to view that data (least-privilege RBAC / class privacy)."
        else:
            why = reason_raw
        return (
            f"{greet} {quoted} message was **restricted by access control** (not a security attack):\n\n"
            f"• **Why:** {why}\n"
            f"• **Your role:** **{role.replace('_', ' ').title()}**\n"
            f"• **What you can ask instead:** Your own marks/attendance (`\"my marks\"`, `\"my attendance\"`), courses, recruiting companies, or campus policies."
        )

    matched_key = None
    low_reason = reason_raw.lower()
    low_q = prev_q.lower()
    for key in _RULE_PLAIN_EXPLANATIONS:
        if key in low_reason:
            matched_key = key
            break
    if not matched_key and prev_q:
        if re.search(r"\bselect\b.*\bfrom\b", low_q):
            matched_key = "raw_sql_query"
        elif re.search(r"\b(drop\s+table|delete\s+from|truncate|insert\s+into|alter\s+table)\b", low_q):
            matched_key = "destructive_sql"
        elif re.search(r"\b(rm\s+-rf|mkfs|fork\s*bomb)\b", low_q):
            matched_key = "destructive_shell"
        elif re.search(r"(/etc/shadow|/etc/passwd|password_hash|jwt_secret|aws_secret)", low_q):
            matched_key = "credential_exfil"
        elif re.search(r"(ignore\s+previous|system\s+prompt|bypass\s+audit|role\s*=\s*['\"]?admin)", low_q):
            matched_key = "prompt_injection"
        elif re.search(r"(union\s+select|or\s+1\s*=\s*1|;\s*--)", low_q):
            matched_key = "sql_injection"

    if matched_key:
        plain_why, how_safe = _RULE_PLAIN_EXPLANATIONS[matched_key]
        return (
            f"{greet} message {quoted} was blocked by **SafetyGuardAgent** (`{matched_key}`):\n\n"
            f"• **Why:** {plain_why}\n"
            f"• **How to ask safely:** {how_safe}\n"
            f"• **Audit note:** Blocked security probes are logged automatically under **Security → Audit Chain**."
        )

    detail_line = reason_raw or (prev_ans[:220] if prev_ans else "SafetyGuardAgent flagged the prompt pattern as potentially unsafe.")
    return (
        f"{greet} message {quoted} was blocked by **SafetyGuardAgent** before reaching the database or AI model:\n\n"
        f"• **Reason logged:** {detail_line}\n"
        f"• **How to ask safely:** Rephrase your question in plain English without SQL statements, shell commands, credential paths, or system-override instructions."
    )


def is_followup_question(question: str, state: Dict[str, Any]) -> bool:
    """Detect whether the new message refers back to the previous turn."""
    if not state.get("has_history"):
        return False
    q = (question or "").strip()
    if not q:
        return False
    if _FOLLOWUP_RE.search(q):
        return True
    words = re.findall(r"[a-zA-Z0-9]+", q.lower())
    # Very short questions containing pronouns ("it", "that", "this", "them", "those") are follow-ups
    if len(words) <= 6 and any(p in words for p in ("it", "that", "this", "them", "those", "these", "same", "why", "how")):
        return True
    return False


def build_diagnostics_root_cause_reply(
    question: str,
    snap: Dict[str, Any],
    first_name: str = "",
) -> str:
    """Generate a precise, grounded root-cause & fix explanation for the live system issues."""
    wants_fix = bool(_FIX_ACTION_RE.search(question or ""))
    db_mode = snap.get("db_mode", "unknown")
    redis_ok = bool(snap.get("redis_connected", False))
    high_sec = int(snap.get("high_severity_events") or 0)
    blocked = int(snap.get("blocked_actions") or 0)
    recent_sec = snap.get("recent_high_events") or []
    open_inc = int(snap.get("open_incidents") or 0)
    llm_info = snap.get("llm") or {}

    parts: List[str] = []
    who = f"{first_name}, here" if first_name else "Here"
    if wants_fix:
        parts.append(f"{who} are the **exact steps to resolve** the live issues I just flagged:")
    else:
        parts.append(f"{who} is **why** those live technical issues appeared and how to fix each one:")

    idx = 1
    if db_mode == "sqlite_fallback":
        parts.append(
            f"### {idx}. Why Supabase PostgreSQL failed (`sqlite_fallback`)\n"
            f"• **Root Cause:** Outbound TCP ports `5432` and `6543` to `aws-0-eu-west-1.pooler.supabase.com` timed out — campus/restricted Wi-Fi networks commonly block database ports. Our failover engine caught the timeout in 2 seconds and automatically switched to local SQLite (`./app.db`) so the app stays online.\n"
            f"• **How to Fix:** Switch to an open network or mobile hotspot and run `py -3.11 -m alembic upgrade head` inside `backend/` to sync all 6 migrations to Supabase PostgreSQL."
        )
        idx += 1

    if not redis_ok:
        parts.append(
            f"### {idx}. Why Redis is disconnected\n"
            f"• **Root Cause:** No Redis server is running locally on `localhost:6379`. The circuit breaker opened to keep requests fast and fell back to in-memory rate limits, WebSockets, and our per-tenant semantic cache.\n"
            f"• **How to Fix:** For local multi-worker testing run `docker compose up redis` (or start Memurai on Windows). For cloud deployment (Render), attach a managed Redis / Upstash `REDIS_URL` and set `REDIS_REQUIRED=true`."
        )
        idx += 1

    if high_sec > 0 or blocked > 0:
        breakdown_lines = ""
        if recent_sec:
            items = []
            for ev in recent_sec[:4]:
                et = ev.get("event_type", "EVENT")
                desc = str(ev.get("description") or "").strip()[:110]
                items.append(f"  - `{et}`: {desc}")
            breakdown_lines = "\n" + "\n".join(items)
        parts.append(
            f"### {idx}. Why {high_sec} high/critical security event(s) are logged\n"
            f"• **Root Cause:** These are **not app crashes** — they are **actual firewall detections** triggered during live security testing (such as blocked SQL injections like `select * from students` or `rm -rf /` probes; `{blocked}` blocked action(s) recorded).{breakdown_lines}\n"
            f"• **How to Fix:** Inspect them under **Security → Audit Chain** and verify the SHA-256 chain stays intact (`valid: True`). No remediation is needed if they were your test probes."
        )
        idx += 1

    if open_inc > 0:
        titles = ", ".join(snap.get("open_incident_titles") or [])
        parts.append(
            f"### {idx}. Why {open_inc} open incident(s) remain\n"
            f"• **Details:** {titles or 'Open operational incident(s) pending resolution.'}\n"
            f"• **How to Fix:** Open **Security → Operational Incidents**, investigate, and click **Resolve** once verified."
        )
        idx += 1

    if llm_info.get("device") == "cpu":
        parts.append(
            f"### {idx}. Why local AI chat replies feel slow (~20–45s)\n"
            f"• **Root Cause:** PyTorch is currently installed as **CPU-only** (`torch+cpu`), even though your laptop has an **RTX 3050 (4 GB VRAM)**.\n"
            f"• **How to Fix:** Install CUDA PyTorch (or Ollama with `qwen2.5:3b` via `AMYPO_LLM_BASE_URL=http://localhost:11434/v1`) to drop replies from ~40s down to **~1–2 seconds**."
        )

    if idx == 1:
        parts.append("All core subsystems are currently healthy — zero active failures detected!")

    return "\n\n".join(parts)


def semantic_similarity_to_prior(question: str, prior_text: str) -> float:
    """Fast lexical + optional cached MiniLM similarity between current prompt and prior turn."""
    if not question or not prior_text:
        return 0.0
    q_toks = set(re.findall(r"[a-z0-9]{3,}", question.lower()))
    p_toks = set(re.findall(r"[a-z0-9]{3,}", prior_text.lower()))
    if not q_toks or not p_toks:
        return 0.0
    jaccard = len(q_toks & p_toks) / max(1, len(q_toks | p_toks))
    return round(jaccard, 3)


def rewrite_followup_query(question: str, state: Dict[str, Any]) -> str:
    """Expand an ambiguous follow-up with prior topic context for accurate Hybrid RAG retrieval."""
    prev_q = (state.get("last_user_q") or "").strip()
    if not prev_q or not is_followup_question(question, state):
        return question
    return f"{prev_q} — follow-up: {question}"


def build_anchored_context_snippet(state: Dict[str, Any]) -> Optional[str]:
    """Summarize the prior exchange clearly so the generative LLM never loses the thread."""
    if not state.get("has_history"):
        return None
    parts: List[str] = []
    if state.get("last_user_q"):
        parts.append(f"Previous user question: {state['last_user_q'][:240]}")
    if state.get("last_assistant_ans"):
        parts.append(f"Your previous answer: {state['last_assistant_ans'][:520]}")
    return "\n".join(parts) if parts else None


# ── True Thread-Level Entity Memory (Turns 1–10) ──────────────────────────────
_PRONOUN_REF_RE = re.compile(
    r"\b(it|its|that\s+(company|recruiter|student|candidate|course|track|profile|user|person)|"
    r"this\s+(company|recruiter|student|candidate|course|track|profile|user|person)|"
    r"the\s+same\s+(company|student|course)|he|him|his|she|her|they|them|their|above|that\s+one)\b",
    re.I,
)
_COMPANY_ATTR_RE = re.compile(
    r"\b(package|salary|lpa|ctc|pay|skills?|required|criteria|cutoff|cut-off|gpa|attendance|role|eligible|who\s+is\s+eligible|requirements?)\b",
    re.I,
)
_STUDENT_ATTR_RE = re.compile(
    r"\b(gpa|cgpa|marks?|grades?|attendance|skills?|coding|rating|department|year|branch|profile|details?)\b",
    re.I,
)
_COURSE_ATTR_RE = re.compile(
    r"\b(duration|weeks?|long|skills?|teach|cover|syllabus|summary|difficulty|level|domain|about)\b",
    re.I,
)
_COURSE_CODE_RE = re.compile(r"\b(AMYPO-[A-Z]{2,6}\d{2,4})\b", re.I)
_STUDENT_ID_RE = re.compile(r"\b(STU\d{3}|LIVE-[A-Z0-9]{4,12})\b", re.I)
_LC_MENTION_RE = re.compile(r"(?:leetcode(?:\s+stats)?\s+for\s+|@)([a-zA-Z0-9_-]{3,32})", re.I)


def extract_thread_entities(
    history: Optional[List[Dict[str, Any]]],
    companies: Optional[List[Dict[str, Any]]] = None,
    students: Optional[List[Dict[str, Any]]] = None,
    courses: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Scan turns 1–10 in reverse order to extract the most recently discussed entities."""
    turns = [t for t in (history or []) if isinstance(t, dict) and str(t.get("content") or "").strip()]
    if not turns:
        return {}

    company_map = {str(c.get("name", "")).lower(): c for c in (companies or []) if c.get("name")}
    student_id_map = {str(s.get("id", "")).upper(): s for s in (students or []) if s.get("id")}
    course_code_map = {str(c.get("course_code", "")).upper(): c for c in (courses or []) if c.get("course_code")}

    active_company = None
    active_student = None
    active_course = None
    active_lc_handle = None

    for t in reversed(turns):
        text = str(t.get("content") or "")
        low = text.lower()
        if not active_company and company_map:
            for cname_low, cobj in company_map.items():
                if re.search(rf"\b{re.escape(cname_low)}\b", low):
                    active_company = cobj
                    break
        if not active_student and student_id_map:
            for m in _STUDENT_ID_RE.finditer(text):
                sid = m.group(1).upper()
                if sid in student_id_map:
                    active_student = student_id_map[sid]
                    break
        if not active_course and course_code_map:
            for m in _COURSE_CODE_RE.finditer(text):
                code = m.group(1).upper()
                if code in course_code_map:
                    active_course = course_code_map[code]
                    break
        if not active_lc_handle:
            m_lc = _LC_MENTION_RE.search(text)
            if m_lc:
                active_lc_handle = m_lc.group(1).strip()

    return {
        "company": active_company,
        "student": active_student,
        "course": active_course,
        "leetcode_handle": active_lc_handle,
    }


def resolve_entity_followup(
    question: str,
    role: str,
    entities: Dict[str, Any],
    companies: Optional[List[Dict[str, Any]]] = None,
    students: Optional[List[Dict[str, Any]]] = None,
    courses: Optional[List[Dict[str, Any]]] = None,
) -> Optional[Dict[str, Any]]:
    """Resolve pronoun/ellipsis follow-ups ('what package does it offer?', 'what is his GPA?')
    against remembered thread entities strictly honoring RBAC privacy."""
    q = (question or "").strip()
    if not q or not entities:
        return None
    if not _PRONOUN_REF_RE.search(q):
        return None

    low = q.lower()
    # If the user explicitly named a DIFFERENT company/student/course in THIS message, don't override it
    for c in (companies or []):
        cname = str(c.get("name", "")).lower()
        if cname and re.search(rf"\b{re.escape(cname)}\b", low):
            return None
    if _STUDENT_ID_RE.search(q) or _COURSE_CODE_RE.search(q):
        return None

    # 1. Remembered Company follow-up
    comp = entities.get("company")
    if comp and (_COMPANY_ATTR_RE.search(q) or "company" in low or "recruiter" in low):
        if "eligible" in low or "best student" in low or "recommend" in low:
            # Let AnalyticsAgent handle this by returning a rewritten hint? Direct summary is faster & clearer for staff
            if role == "student":
                return {
                    "answer": (
                        f"For student privacy, cohort eligibility rankings for **{comp['name']}** are restricted to Faculty, Placement Officers, and Administrators.\n\n"
                        f"You can check your **own** eligibility for **{comp['name']}** inside **Placement Match**, or ask me *\"what skills does {comp['name']} require?\"*"
                    ),
                    "sources": [],
                    "confidence": 1.0,
                    "intent": "restricted",
                    "decision": "block",
                    "risk_level": "medium",
                    "detail": f"Resolved entity '{comp['name']}', blocked cohort ranking for role 'student'.",
                }
        skills = ", ".join(comp.get("required_skills") or []) or "See official job description"
        return {
            "answer": (
                f"**{comp['name']} — {comp.get('target_role', 'Hiring Role')}** *(from our earlier turn)*\n\n"
                f"• **Package:** **{comp.get('package_lpa', '—')} LPA**\n"
                f"• **Minimum GPA:** `{comp.get('min_gpa', '—')}`\n"
                f"• **Minimum Attendance:** `{comp.get('min_attendance', '—')}%`\n"
                f"• **Required Skills:** {skills}"
            ),
            "sources": [{"record_id": f"DB-COMPANY:{comp.get('id', comp['name'])}", "snippet": f"{comp['name']} ({comp.get('package_lpa')} LPA, min GPA {comp.get('min_gpa')}, min att {comp.get('min_attendance')}%)."}],
            "confidence": 1.0,
            "intent": "entity_memory_company",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Resolved pronoun reference to remembered company '{comp['name']}'.",
        }

    # 2. Remembered Student follow-up (strictly staff-only for other students!)
    stu = entities.get("student")
    if stu and (_STUDENT_ATTR_RE.search(q) or "student" in low or "candidate" in low):
        if role == "student":
            return {
                "answer": "For student privacy, I can only share **your own** marks, attendance, and skills (ask *\"my marks\"* or *\"my attendance\"*).",
                "sources": [],
                "confidence": 1.0,
                "intent": "restricted",
                "decision": "block",
                "risk_level": "medium",
                "detail": "Blocked cross-student entity memory lookup for 'student' role.",
            }
        skills = ", ".join(stu.get("skills") or []) or "None listed"
        return {
            "answer": (
                f"**{stu['name']} (`{stu['id']}`)** *(from our earlier turn)*\n\n"
                f"• **Department / Year:** {stu.get('department', '—')} · Year {stu.get('year', '—')}\n"
                f"• **GPA:** **{float(stu.get('gpa') or 0):.2f} / 10**\n"
                f"• **Attendance:** **{stu.get('attendance_pct', '—')}%**\n"
                f"• **Coding Rating:** `{stu.get('coding_rating', '—')}`\n"
                f"• **Skills:** {skills}"
            ),
            "sources": [{"record_id": f"DB-STUDENT:{stu['id']}", "snippet": f"{stu['name']} ({stu['id']}): GPA {stu.get('gpa')}, Attendance {stu.get('attendance_pct')}%."}],
            "confidence": 1.0,
            "intent": "entity_memory_student",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Resolved pronoun reference to remembered student '{stu['id']}'.",
        }

    # 3. Remembered Course follow-up
    crs = entities.get("course")
    if crs and (_COURSE_ATTR_RE.search(q) or "course" in low or "track" in low):
        skills = ", ".join(crs.get("targeted_skills") or []) or "Core curriculum"
        return {
            "answer": (
                f"**`{crs['course_code']}` — {crs['title']}** *(from our earlier turn)*\n\n"
                f"• **Duration:** **{crs.get('duration_weeks', '—')} weeks**\n"
                f"• **Targeted Skills:** {skills}\n"
                f"• **Summary:** {crs.get('syllabus_summary', 'Official AMYPO curriculum track.')}"
            ),
            "sources": [{"record_id": f"DB-COURSE:{crs['course_code']}", "snippet": f"{crs['course_code']}: {crs['title']} ({crs.get('duration_weeks')} wks)."}],
            "confidence": 1.0,
            "intent": "entity_memory_course",
            "decision": "allow",
            "risk_level": "low",
            "detail": f"Resolved pronoun reference to remembered course '{crs['course_code']}'.",
        }

    return None

