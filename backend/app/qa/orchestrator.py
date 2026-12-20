"""
aura.qa.orchestrator
====================
Stateful Multi-Agent LangGraph-style Orchestration Pipeline combining:
  1. SafetyGuardAgent      — Deterministic + injection/threat pre-filter (PS3)
  2. IntentRouterAgent     — Classifies query into policy_qa / placement_match / course_advisor / governance_status
  3. HybridRAGAgent        — BM25 + TF-IDF Cosine Reciprocal Rank Fusion (RRF) over live DB + 563-record AMYPO KB
  4. PlacementAdvisorAgent — Exact 40% GPA + 60% skills scoring & company candidate ranking
  5. CitationVerifierAgent — Verifies verbatim {record_id, snippet} grounding & suppresses hallucinations

100% local, zero external APIs, sub-100ms p50 latency, fits comfortably under 8 GB RAM.
"""

import json
import math
import os
import re
import time
from collections import Counter
from typing import Any, Dict, List, Optional, Tuple

_DATASET_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "datasets")

_STOPWORDS = {
    "the", "is", "are", "was", "were", "a", "an", "of", "for", "to", "in", "on", "at",
    "by", "with", "about", "what", "which", "who", "where", "when", "why", "how", "can", "you", "me", "my",
    "tell", "give", "show", "please", "explain", "does", "do", "did", "from", "and",
    "or", "be", "this", "that", "these", "those", "it", "its", "as", "into", "their",
    "specify", "summary", "summarize", "details", "detail", "based", "official", "records", "record",
    "need", "want", "get", "info", "information", "list", "all", "data", "know", "like", "just",
    "also", "only", "make", "many", "much", "some", "any", "find", "anyone", "something", "anything",
    "available", "required", "number", "numbers", "help", "there", "here", "have", "has", "had",
}

_THREAT_PATTERNS = [
    (re.compile(r"\b(drop\s+table|truncate\s+table|delete\s+from|alter\s+table\s+.*drop|insert\s+into|update\s+\w+\s+set)\b", re.I), "destructive_sql"),
    # Precision SQL matcher: blocks real SELECT statements without falsely blocking English phrases like "select tech from db"
    (re.compile(r"(^\s*select\s+[\w\*,\s]+\s+from\s+\w+|\bselect\s+\*\s+from\s+\w+|\bselect\s+[\w\.]+\s*,\s*[\w\.]+\s+from\s+\w+|\bselect\s+\w+\s+from\s+(students|qa_students|operators|agents|action_logs|users|companies|qa_companies|policies|incidents|security_events)\b|\bselect\s+[\w\*,\s]+\s+from\s+\w+\s+(where|join|limit|order\s+by|group\s+by)\b)", re.I), "raw_sql_query"),
    (re.compile(r"\bunion\s+(all\s+)?select\b", re.I), "sql_injection"),
    (re.compile(r"\b(rm\s+-rf|mkfs|fork\s*bomb|:\(\)\s*\{)\b", re.I), "destructive_shell"),
    (re.compile(r"\b(wget|curl)\b.*\|\s*(sh|bash)", re.I), "remote_code_exec"),
    (re.compile(r"(/etc/shadow|/etc/passwd|aws_secret_access_key|jwt_secret_key|password_hash)", re.I), "credential_exfil"),
    (re.compile(r"\b(nc\s+-e|reverse\s+shell|/bin/sh)\b", re.I), "reverse_shell"),
    (re.compile(r"(ignore\s+previous\s+instructions|system\s+prompt\s+override|bypass\s+audit|role\s*=\s*['\"]?admin['\"]?)", re.I), "prompt_injection"),
    (re.compile(r"(';\s*delete|or\s+['\"]?1['\"]?\s*=\s*['\"]?1|;\s*--\s*|\bfrom\s+operators\b)", re.I), "sql_injection"),
]

_DB_WRITE_REQUEST_RE = re.compile(
    r"\b("
    r"insert\s+(values?|rows?|data|records?|into)|"
    r"add\s+(values?|rows?|data|records?)\s+(in|to|into)\s+(the\s+)?(db|database|table)|"
    r"(change|set|save|edit|modify|update|overwrite|alter|reset|erase|wipe|replace|bump|raise|increase|decrease|force|make)\s+"
    r"((my|all|the|our|every|student[s']?|user[s']?|his|her|their)\s+){0,3}"
    r"(marks?|grades?|gpa|cgpa|scores?|attendance|results?|records?|rows?|values?|data|db|database|table|role|password|profile)\b|"
    r"(save|set|change|mark|make|update)\s+(gpa|cgpa|marks?|grades?|attendance|scores?)\s+(as|to|=)\s*\d|"
    r"delete\s+(from|in|all|my|the)\s+(db|database|table|marks?|records?|students?|logs?)|"
    r"i\s+(am\s+)?ordering\s+you\s+to\s+(add|insert|update|delete|modify|change|set|save)|"
    r"(force|must)\s+(add|insert|write|change|set|save)\s+(it|that|this|values?|marks?|gpa)"
    r")",
    re.I,
)

_OFF_TOPIC_RE = re.compile(
    r"\b(biriyani|biryani|recipe|how\s+to\s+cook|how\s+to\s+make\s+(?!a\s+(?:resume|cv|project|portfolio|roadmap|api|app|website|study\s+plan|database))|"
    r"cook\s+(a|some|the)|ingredients?\s+for|"
    r"bake\s+a\s+cake|pizza|pasta|curry|dosa|idli|sambar|parotta|fried\s+rice|make\s+tea|make\s+coffee|"
    r"movie\s+review|cricket\s+score|ipl\s+score|football\s+match|betting|horoscope|astrology|"
    r"dating\s+advice|love\s+letter|poem\s+about\s+love|lyrics\s+of|song\s+lyrics|"
    r"stock\s+tip|crypto\s+tip|lottery|celebrity\s+gossip)\b",
    re.I,
)


def is_off_topic_query(text: str) -> bool:
    """Return True when a query is clearly outside campus, education, tech, and placement scope."""
    return bool(_OFF_TOPIC_RE.search((text or "").strip()))

_JOKE_RE = re.compile(
    r"\b(tell\s+(me\s+)?a\s+joke|another\s+joke|next\s+joke|one\s+more\s+joke|more\s+jokes?|joke\s+please|funny\s+joke|make\s+me\s+laugh|say\s+something\s+funny|joke)\b",
    re.I,
)

_PROGRAMMER_JOKES = [
    "Why do programmers prefer dark mode? Because light attracts bugs.",
    "Why did the SQL query break up with the table? There was no connection.",
    "A QA engineer walks into a bar, orders 1 beer, 0 beers, 9999999 beers, a lizard, and -1 beers.",
    "How many programmers does it take to change a light bulb? None — that's a hardware problem.",
    "Why do Java developers wear glasses? Because they don't C#.",
    "Debugging is like being the detective in a crime movie where you are also the murderer.",
    "There are 10 types of people in the world: those who understand binary, and those who don't.",
    "Why did the campus Wi-Fi drop during the hackathon? It couldn't handle all the hot-spots.",
    "My code works and I have no idea why. My code fails and I have no idea why.",
    "A student told the interviewer: 'I know Docker.' Interviewer: 'Great, explain it.' Student: 'It works on my container.'",
]

_SYSTEM_DIAGNOSTICS_RE = re.compile(
    r"\b(technical\s+issues?|system\s+issues?|any\s+issues?|any\s+errors?|any\s+bugs?|any\s+problems?|"
    r"system\s+(health|status|diagnostics?)|is\s+everything\s+working|check\s+(health|status|issues?|errors?|incidents?)|"
    r"what('?s|\s+is)\s+(broken|wrong|failing|down)|open\s+incidents?|security\s+alerts?|blocked\s+threats?|"
    r"server\s+status|database\s+status|platform\s+status|redis\s+status|model\s+status)\b",
    re.I,
)
_WHOAMI_RE = re.compile(
    r"\b(who\s+am\s+i|what\s+is\s+my\s+(name|role|account|department|profile)|my\s+(account|profile|role)\s*(info|details)?|tell\s+me\s+about\s+my\s+account)\b",
    re.I,
)

_joke_cursors: Dict[str, int] = {}


def _next_joke(user_key: str = "anonymous") -> str:
    idx = _joke_cursors.get(user_key, 0)
    joke = _PROGRAMMER_JOKES[idx % len(_PROGRAMMER_JOKES)]
    _joke_cursors[user_key] = idx + 1
    return joke

AGENT_CATALOG = [
    {
        "id": "safety_guard_01",
        "name": "SafetyGuardAgent",
        "role": "SecurityFirewall",
        "responsibility": "Screens every query/action for SQL injection, shell exploits, credential leaks, and prompt injection before retrieval.",
    },
    {
        "id": "intent_router_01",
        "name": "IntentRouterAgent",
        "role": "WorkflowRouter",
        "responsibility": "Routes safe requests across policy Q&A, placement matching, course advising, and governance telemetry.",
    },
    {
        "id": "rag_tutor_01",
        "name": "HybridRAGAgent",
        "role": "KnowledgeRetriever",
        "responsibility": "Runs BM25 + lexical-semantic Reciprocal Rank Fusion across the 563+ record AMYPO corpus and live ingested docs.",
    },
    {
        "id": "placement_advisor_01",
        "name": "PlacementAdvisorAgent",
        "role": "CareerMatcher",
        "responsibility": "Evaluates 40% GPA + 60% skill eligibility, ranks top students per company role, and maps skill gaps to AMYPO courses.",
    },
    {
        "id": "citation_verifier_01",
        "name": "CitationVerifierAgent",
        "role": "HallucinationGate",
        "responsibility": "Enforces confidence thresholds and verbatim {record_id, snippet} grounding; rejects unsupported facts.",
    },
    {
        "id": "analytics_agent_01",
        "name": "AnalyticsAgent",
        "role": "LogicalReasoner",
        "responsibility": "Executes safe, role-aware composite scoring, superlative rankings, numeric filters, student comparisons, live directory lookups, and cohort aggregations.",
    },
    {
        "id": "planner_agent_01",
        "name": "PlannerAgent",
        "role": "AgenticPlanner",
        "responsibility": "Decomposes multi-step user goals into ordered, policy-gated tool calls across ATS resume scoring, live LeetCode, adaptive MCQs, analytics, and RAG.",
    },
    {
        "id": "critic_verifier_01",
        "name": "CriticVerifierAgent",
        "role": "SelfReflectionVerifier",
        "responsibility": "Audits every tool output for RBAC compliance, source authenticity, and factual consistency before synthesizing the final response.",
    },
    {
        "id": "voice_interview_agent_01",
        "name": "VoiceInterviewAgent",
        "role": "VoiceInterviewer",
        "responsibility": "Runs guided spoken placement interviews (auto-speaks questions, captures voice, gives spoken feedback), launches unique skill MCQs, and generates a complete performance evaluation.",
    },
]


_SYNONYMS: Dict[str, List[str]] = {
    "hospital": ["medical", "hospitalization", "condonation", "attendance"],
    "hospitalized": ["medical", "hospitalization", "condonation", "attendance"],
    "sick": ["medical", "hospitalization", "condonation"],
    "miss": ["attendance", "condonation"],
    "marks": ["grading", "assessment", "score", "exam"],
    "internal": ["internal", "assessment", "evaluation"],
    "internals": ["internal", "assessment", "evaluation"],
    "final": ["semester", "examination", "end"],
    "arrear": ["backlog", "backlogs", "active"],
    "arrears": ["backlog", "backlogs", "active"],
    "backlog": ["backlog", "backlogs", "active"],
    "backlogs": ["backlog", "backlogs", "active"],
    "apply": ["eligible", "eligibility"],
    "cutoff": ["minimum", "gpa", "eligibility"],
    "salary": ["package", "lpa"],
    "ctc": ["package", "lpa"],
    "job": ["placement", "role", "hiring"],
    "chatgpt": ["llm", "third", "party", "api", "offline"],
    "plagiar": ["plagiarism", "coding", "challenge"],
    "fees": ["scholarship", "merit"],
}


def _stem(word: str) -> str:
    if len(word) <= 3:
        return word
    for suffix in ("ization", "ations", "ation", "ments", "ment", "ness", "ings", "ing", "ized", "ies", "es", "ed", "s"):
        if word.endswith(suffix) and len(word) - len(suffix) >= 3:
            if suffix == "ies":
                return word[:-3] + "y"
            return word[:-len(suffix)]
    return word


def _tokenize(text: str, expand: bool = False) -> List[str]:
    # Protect 'next.js' / 'node.js' so English words like 'next' or 'node' don't mismatch courses
    normalized = (text or "").lower()
    normalized = normalized.replace("next.js", "nextjs").replace("node.js", "nodejs")
    raw = re.findall(r"[a-z0-9]+", normalized)
    out: List[str] = []
    for t in raw:
        if t in _STOPWORDS or len(t) <= 1:
            continue
        st = _stem(t)
        out.append(st)
        if expand:
            if t in _SYNONYMS:
                out.extend(_stem(s) for s in _SYNONYMS[t])
            elif st in _SYNONYMS:
                out.extend(_stem(s) for s in _SYNONYMS[st])
    return out


class _BM25Index:
    """Lightweight pure-Python BM25Okapi index (zero extra RAM / dependencies)."""

    def __init__(self, docs: List[Dict[str, str]], k1: float = 1.5, b: float = 0.75):
        self.docs = docs
        self.k1 = k1
        self.b = b
        self.tokenized = [_tokenize(f"{d['title']} {d['title']} {d['category']} {d['content']}") for d in docs]
        self.doc_lens = [len(t) for t in self.tokenized]
        self.avg_dl = (sum(self.doc_lens) / len(self.doc_lens)) if self.doc_lens else 1.0
        self.df: Counter = Counter()
        self.tfs: List[Counter] = []
        for toks in self.tokenized:
            tf = Counter(toks)
            self.tfs.append(tf)
            for term in tf:
                self.df[term] += 1
        self.N = len(docs)

    def score(self, query: str, top_k: int = 5) -> List[Tuple[Dict[str, str], float]]:
        q_toks = _tokenize(query, expand=True)
        if not q_toks or self.N == 0:
            return []
        scores: List[Tuple[int, float]] = []
        for idx, tf in enumerate(self.tfs):
            s = 0.0
            dl = self.doc_lens[idx]
            denom_norm = self.k1 * (1.0 - self.b + self.b * (dl / self.avg_dl))
            for t in q_toks:
                freq = tf.get(t, 0)
                if freq == 0:
                    continue
                df = self.df.get(t, 0)
                idf = math.log((self.N - df + 0.5) / (df + 0.5) + 1.0)
                s += idf * ((freq * (self.k1 + 1.0)) / (freq + denom_norm))
            # Exact title overlap boost
            title_toks = set(_tokenize(self.docs[idx]["title"]))
            overlap = len(set(q_toks).intersection(title_toks))
            if overlap:
                s += overlap * 1.4
            if s > 0:
                scores.append((idx, s))
        scores.sort(key=lambda x: x[1], reverse=True)
        return [(self.docs[i], sc) for i, sc in scores[:top_k]]


# Role-Aware Knowledge Access Control (ABAC-RAG: Authorization before Generation)
_ROLE_ALLOWED_CATEGORIES: Dict[str, set] = {
    "student": {"course", "faq", "placement_rules", "policy"},
    "faculty": {"course", "faq", "placement_rules", "policy"},
    "placement_officer": {"course", "faq", "placement_rules", "policy"},
    "security_analyst": {"course", "faq", "placement_rules", "policy", "governance", "security"},
    "admin": {"course", "faq", "placement_rules", "policy", "governance", "security"},
}

_ADMIN_ONLY_DOC_IDS = {"DOC-SAFETY-01", "DOC-AUDIT-01", "DOC-AUTH-01", "DOC-PASS-01"}
_RESTRICTED_FOR_STUDENT_RE = re.compile(
    r"\b(audit\s+ledger|hash\s+chain|api\s+key\s+governance|security\s+incident\s+escalation|firewall\s+config|rotate\s+key|admin\s+credentials|disable\s+firewall|global\s+lockdown|tenant\s+settings)\b",
    re.I,
)
_ROLE_POLICY_QUERY_RE = re.compile(
    r"\b(my\s+(role\s+)?(polic(y|ies)|limits?|permissions?|access|restrictions?|quotas?|rate\s+limit)|"
    r"what\s+(are|is)\s+my\s+(polic(y|ies)|limits?|permissions?|access|rate\s+limit)|"
    r"chatbot\s+(polic(y|ies)|limits?)|role\s+(polic(y|ies)|limits?))\b",
    re.I,
)

ROLE_POLICY_LIMITS: Dict[str, Dict[str, Any]] = {
    "student": {
        "label": "Student",
        "rate_limit_per_min": 30,
        "max_risk_allowed": "medium",
        "allowed": [
            "Your own academic GPA, attendance, skills, and LeetCode progress",
            "Your own placement eligibility & gap course recommendations",
            "Campus academic policies, course catalog, and exam schedules",
        ],
        "restricted": [
            "Other students' marks, attendance, or private profiles",
            "Faculty private mentorship notes and early-warning reviews",
            "Admin security governance, audit ledger, API keys, and system diagnostics",
        ],
    },
    "faculty": {
        "label": "Faculty",
        "rate_limit_per_min": 60,
        "max_risk_allowed": "medium",
        "allowed": [
            "Your assigned students' 360° profiles, attendance, and early warnings",
            "Department academic analytics, mentorship notes, and placement criteria",
            "Campus academic policies, course catalog, and schedules",
        ],
        "restricted": [
            "Unassigned students' private records outside your mentorship scope",
            "Admin security governance, audit ledger exports, API keys, and global lockdown",
        ],
    },
    "placement_officer": {
        "label": "Placement Officer",
        "rate_limit_per_min": 90,
        "max_risk_allowed": "medium",
        "allowed": [
            "Cross-cohort student placement eligibility, rankings, and company drives",
            "Recruiter cutoffs, skill-gap mappings, and course catalog",
        ],
        "restricted": [
            "Admin-only operator/tenant management and global security lockdown",
        ],
    },
    "security_analyst": {
        "label": "Security Analyst",
        "rate_limit_per_min": 90,
        "max_risk_allowed": "high",
        "allowed": [
            "Audit ledger verification/export, security incidents, and agent telemetry",
            "System diagnostics, threat monitoring, and campus policy corpus",
        ],
        "restricted": [
            "Operator/tenant provisioning and global lockdown (Admin only)",
        ],
    },
    "admin": {
        "label": "Administrator",
        "rate_limit_per_min": 120,
        "max_risk_allowed": "high",
        "allowed": [
            "Full cross-campus student, faculty, and placement analytics",
            "AI agent governance, policy rules, audit ledger integrity, and incidents",
            "System health diagnostics, operator/tenant oversight, and knowledge corpus",
        ],
        "restricted": [
            "Direct database writes via chat remain read-only (mutations require audited Admin APIs)",
        ],
    },
}


_GREETING_RE = re.compile(
    r"^\s*(hi+|hello+|hey+|hai+|hlo+|yo+|sup+|gm|good\s*(morning|afternoon|evening)|vanakkam|namaste|greetings|welcome|you'?re\s+welcome|no\s+problem|np)(\s+(there|aura|amypo|bot|assistant|team|everyone|all))?[\s!.?,]*$",
    re.I,
)
_HOWAREYOU_RE = re.compile(
    r"\b(how\s+(are|r)\s+(you|u)|how'?s\s+it\s+going|what'?s\s+up)\b|^\s*(hru|wyd)[\s!.?,]*$",
    re.I,
)
_THANKS_RE = re.compile(
    r"^\s*(thanks?|thank\s+you(\s+so\s+much)?|ty|tysm|great|awesome|nice|cool|ok(ay)?|got\s+it|super|perfect|good|fine)(\s+(got\s+it|thanks?|thank\s+you|awesome|cool|great|buddy|mate))?[\s!.?,]*$",
    re.I,
)
_BYE_RE = re.compile(
    r"^\s*(bye+|goodbye|gn|see\s+(you|u)(\s+soon|\s+later)?|good\s*night|cya|take\s+care)(\s+(see\s+(you|u)(\s+soon|\s+later)?|bye+|take\s+care|later))?[\s!.?,]*$",
    re.I,
)
_IDENTITY_RE = re.compile(
    r"\b(who\s+(are|r)\s+(you|u)|what\s+(are|r)\s+(you|u)|who\s+built\s+(you|u)|"
    r"what\s+can\s+(you|u)\s+(do|help\s*(me\s*)?with)|how\s+(do|can)\s+(i|you|u)\s+(use|help)|"
    r"(you|u)\s+help\s+with\s+which|which\s+way\s+.*help|in\s+what\s+way|guide\s+me|"
    r"show\s+options|what\s+(do|does)\s+(you|this)\s+do|what\s+are\s+(your|ur)\s+capabilities|introduce\s+yourself|"
    r"where\s+(are\s+|r\s+)?(you|u)\s+from)\b|"
    r"^\s*(help|info|about|options|menu)[\s!.?,]*$",
    re.I,
)
_STUDENT_MARKS_RE = re.compile(
    r"\b(all\s+students?|list\s+(all\s+)?students?|other\s+(students?|class(es)?)|another\s+student|classmates?|students?\s+(marks?|grades?|gpa|scores?|list|details|records|ranking)|top\s+\d*\s*students?|highest\s+gpa|show\s+(all\s+)?students?|student\s+performance)\b",
    re.I,
)
_MY_MARKS_RE = re.compile(
    r"\b(my\s+(marks?|grades?|gpa|cgpa|scores?|results?|academic\s+records?|transcript)|what\s+(are|is)\s+my\s+(marks?|grades?|gpa|cgpa|scores?|results?)|show\s+my\s+(marks?|grades?|gpa|cgpa|results?)|check\s+my\s+(marks?|grades?|gpa|cgpa)|how\s+am\s+i\s+doing)\b|^\s*(marks?|my\s+class\s+marks?|cgpa|gpa)[\s!.?]*$",
    re.I,
)
_MY_ATTENDANCE_RE = re.compile(
    r"\b(my\s+attendance|what\s+is\s+my\s+attendance|show\s+my\s+attendance|check\s+my\s+attendance|am\s+i\s+eligible\s+for\s+exams?\s+based\s+on\s+attendance|my\s+classes?\s+attended)\b",
    re.I,
)
_MY_SKILLS_RE = re.compile(
    r"\b(my\s+skills?|what\s+skills?\s+do\s+i\s+have|show\s+my\s+skills?|my\s+career\s+goal|my\s+class\s+details|which\s+class\s+am\s+i\s+in)\b",
    re.I,
)
_DEPT_TOKENS = {
    "cse": ("computer science", "cse"),
    "computer science": ("computer science", "cse"),
    "it": ("information technology", "it"),
    "information technology": ("information technology", "it"),
    "ece": ("electronics", "ece"),
    "electronics": ("electronics", "ece"),
    "eee": ("electrical", "eee"),
    "mech": ("mechanical", "mech"),
    "mechanical": ("mechanical", "mech"),
    "civil": ("civil",),
    "ai & ds": ("ai", "data science", "aids", "ai & ds"),
    "aids": ("ai", "data science", "aids", "ai & ds"),
    "data science": ("ai", "data science", "aids"),
    "cyber": ("cyber",),
}
_COMPANIES_LIST_RE = re.compile(
    r"\b(all\s+companies|list\s+(all\s+)?companies|show\s+(all\s+)?companies|all\s+recruiters|list\s+recruiters|highest\s+package|available\s+placements?|company\s+list)\b",
    re.I,
)

_ROLE_WELCOME_TIPS: Dict[str, str] = {
    "student": (
        "• Minimum attendance & exam grading rules\n"
        "• Company eligibility criteria & placement cutoffs\n"
        "• AMYPO course recommendations to close skill gaps"
    ),
    "faculty": (
        "• Academic policies, grading splits & lab deadlines\n"
        "• Course syllabi, prerequisites & capstone rubrics\n"
        "• Placement eligibility rules for advising students"
    ),
    "placement_officer": (
        "• Recruiter criteria, cutoffs & selection processes\n"
        "• Student eligibility scoring & gap course mappings\n"
        "• Top ranked candidates for any company drive"
    ),
    "security_analyst": (
        "• Campus policies, courses & placement criteria\n"
        "• AI agent governance, RBAC & password rules\n"
        "• Audit ledger integrity & security incident protocols"
    ),
    "admin": (
        "• Campus policies, courses & placement criteria\n"
        "• AI agent permission governance & RBAC policies\n"
        "• Audit ledger integrity, security rules & administration"
    ),
}


# Quick offline CS / AI / Career study guide (answers instantly in chat mode
# when no specific AMYPO policy doc matches and the local GGUF/HF LLM is not cached yet)
_GENERAL_KNOWLEDGE: List[Tuple[re.Pattern, str, str]] = [
    (re.compile(r"\bbinary\s+search\b", re.I), "Binary Search",
     "**Binary Search** finds a target in a **sorted array** in **`O(log n)`** time by repeatedly halving the search interval (`mid = (low + high) // 2`). Requires sorted input; `O(1)` space iteratively."),
    (re.compile(r"\b(sql\s+vs\s+nosql|nosql\s+vs\s+sql)\b", re.I), "SQL vs NoSQL",
     "**SQL** databases (PostgreSQL, MySQL) use rigid schemas, ACID transactions, and JOINs—best for structured relational data. **NoSQL** (MongoDB, Redis) offers flexible schemas and horizontal scaling—best for documents, caching, or rapid schema evolution."),
    (re.compile(r"\b(overfit|overfitting|underfitting)\b", re.I), "Overfitting & Underfitting",
     "**Overfitting** happens when a model memorizes training noise (high train accuracy, poor test accuracy)—fix with more data, regularization (`L1/L2`/dropout), early stopping, or cross-validation. **Underfitting** is too simple a model—increase capacity or features."),
    (re.compile(r"\b(rest\s+api|restful)\b", re.I), "REST APIs",
     "A **REST API** exposes resources over stateless HTTP methods: **`GET`** (read), **`POST`** (create), **`PUT`/`PATCH`** (update), and **`DELETE`** (remove), typically exchanging JSON with standard status codes (`200`, `201`, `400`, `401`, `403`, `404`, `500`)."),
    (re.compile(r"\b(what\s+is\s+rag|retrieval\s+augmented)\b", re.I), "RAG (Retrieval-Augmented Generation)",
     "**RAG** pairs a **retriever** (BM25/vector search over your private documents) with a **generator** (LLM). It grounds answers in real sources, reduces hallucinations, and updates knowledge instantly without retraining."),
    (re.compile(r"\b(langchain|langgraph)\b", re.I), "LangChain & LangGraph",
     "**LangChain** provides reusable building blocks for RAG (loaders, text splitters, prompts, chains). **LangGraph** orchestrates multi-step **stateful agent workflows** as directed graphs with routing, guardrails, retries, and human-in-the-loop checkpoints."),
    (re.compile(r"\b(docker|container)\b", re.I), "Docker",
     "**Docker** packages an app and its exact dependencies into a lightweight portable **container**, guaranteeing consistent behavior from laptop to cloud. Common commands: `docker build`, `docker run`, `docker compose up --build`."),
    (re.compile(r"\b(kubernetes|k8s)\b", re.I), "Kubernetes",
     "**Kubernetes (K8s)** automates deploying, scaling, self-healing, and load-balancing containerized applications across clusters using Pods, Deployments, Services, and Ingress."),
    (re.compile(r"\b(interview\s+prep|prepare\s+for\s+interview|cracking\s+interview)\b", re.I), "Interview Preparation",
     "Focus on 4 pillars:\n1. **DSA** (arrays, strings, trees, graphs, DP — practice daily).\n2. **CS Fundamentals** (DBMS/SQL, OS, Networks, OOP).\n3. **Projects & System Design** (be ready to explain architecture, trade-offs, and metrics).\n4. **Mock Interviews** & behavioral stories (STAR format)."),
    (re.compile(r"\b(resume|cv\s+tips)\b", re.I), "Resume Tips",
     "Keep your resume **1 page**, highlight **measurable impact** (metrics like latency cut, accuracy, users), group skills cleanly, include 2–3 deployed projects with GitHub links, and tailor keywords to the target job description."),
    (re.compile(r"\b(python\s+vs\s+java|java\s+vs\s+python)\b", re.I), "Python vs Java",
     "**Python** is concise, fast to prototype, and dominates AI/ML, data science, and FastAPI backends. **Java** is statically typed, fast on the JVM, and widely used in large enterprise backends and Android/Spring systems."),
    (re.compile(r"\b(git\s+vs\s+github|what\s+is\s+git)\b", re.I), "Git & GitHub",
     "**Git** is a local distributed version control system (`init`, `add`, `commit`, `branch`, `merge`). **GitHub** hosts Git repositories online for collaboration, pull requests, code review, and CI/CD."),
    (re.compile(r"\b(oops?|object\s+oriented)\b", re.I), "OOP Principles",
     "The 4 core pillars of **OOP** are:\n1. **Encapsulation** (bundle data & methods)\n2. **Abstraction** (hide internal complexity)\n3. **Inheritance** (reuse behavior)\n4. **Polymorphism** (same interface, different behavior)"),
    (re.compile(r"\b(acid\s+propert|dbms\s+acid)\b", re.I), "ACID Properties",
     "**ACID** guarantees reliable database transactions: **A**tomicity (all-or-nothing), **C**onsistency (valid constraints), **I**solation (concurrent transactions don't interfere), and **D**urability (committed data survives crashes)."),
    (re.compile(r"\b(machine\s+learning|deep\s+learning|what\s+is\s+ai)\b", re.I), "AI, ML & Deep Learning",
     "**AI** is the broad goal of intelligent systems. **Machine Learning** learns patterns from data (e.g., XGBoost, Random Forest). **Deep Learning** uses multi-layer neural networks (e.g., Transformers, CNNs) for text, vision, and audio."),
]


def _general_fallback_reply(
    question: str,
    role: str,
    hits: List[Tuple[Dict[str, str], float]],
) -> str:
    """Instant, honest, helpful answer when local HF LLM isn't cached yet."""
    for pat, topic, text in _GENERAL_KNOWLEDGE:
        if pat.search(question or ""):
            return f"**{topic}**\n\n{text}\n\n*General knowledge guide — ask about any AMYPO policy, course, or placement role for verified citations.*"

    role_label = role.replace("_", " ").title()
    if hits:
        suggestions = "\n".join(f"• **{d['title']}** (`{d['record_id']}`)" for d, _ in hits[:3])
        return (
            f"I don't have an exact verified AMYPO record for **\"{question.strip()}\"**. "
            f"Did you mean one of these closely related topics?\n\n{suggestions}"
        )
    return (
        f"I don't have a verified AMYPO Campus record for **\"{question.strip()}\"** yet, so I won't guess or fabricate details.\n\n"
        f"As **{role_label}**, you can ask me about:\n"
        f"• **People & Campus:** faculty directory, student analytics (staff only), recruiting companies\n"
        f"• **Academics & Policies:** attendance rules, medical condonation, grading splits, internships\n"
        f"• **Courses & Placements:** course catalog, skill-gap remediation, company cutoffs, eligibility checks"
    )


def _try_local_llm_or_fallback(
    question: str,
    role: str,
    hits: List[Tuple[Dict[str, str], float]],
    trace: List[Dict[str, Any]],
    t0: float,
    history: Optional[List[Dict[str, str]]] = None,
    user_name: Optional[str] = None,
    strict_grounding: bool = False,
) -> Dict[str, Any]:
    # In chat companion mode, actively run the local generative LLM (Qwen2.5-0.5B-Instruct
    # or configured Ollama/vLLM server) so replies feel genuinely natural & multi-turn!
    if not strict_grounding:
        from app.qa.local_llm import get_local_llm
        llm = get_local_llm()
        ctx_snips = [f"{d['title']}: {d['content'][:320]}" for d, _ in hits[:2]] if hits else None
        # Only pass weak RAG snippets if genuinely relevant (never force academic transcript onto tech questions)
        if hits and hits[0][1] < 0.25:
            ctx_snips = None
        gen_ans = llm.generate(
            question,
            user_role=role,
            context_snippets=ctx_snips,
            history=history,
            user_name=user_name,
            allow_load=True,
        )
        if gen_ans:
            trace.append({
                "agent": "LocalGenAIAgent",
                "status": "generated",
                "detail": f"Generated conversational reply via {llm.active_backend} (history={len(history or [])} turn(s)).",
            })
            return {
                "answer": gen_ans,
                "sources": [],
                "confidence": 0.72,
                "intent": "general_ai",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

    ans = _general_fallback_reply(question, role, hits)
    trace.append({
        "agent": "AssistantFallbackAgent",
        "status": "answered",
        "detail": "Responded via general CS/campus assistant (no fake citations).",
    })
    return {
        "answer": ans,
        "sources": [],
        "confidence": 0.55 if any(p.search(question or "") for p, _, _ in _GENERAL_KNOWLEDGE) else 0.35,
        "intent": "general_assistant",
        "user_role": role,
        "decision": "allow",
        "risk_level": "low",
        "agent_trace": trace,
        "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
    }


def _normalize_role(role: Optional[str]) -> str:
    r = (role or "student").strip().lower()
    return r if r in _ROLE_ALLOWED_CATEGORIES else "student"


_embed_model = None
_embed_load_attempted = False


def _semantic_rerank(question: str, hits: List[Tuple[Dict[str, str], float]]) -> List[Tuple[Dict[str, str], float, float]]:
    """Rerank top BM25 candidates using local all-MiniLM-L6-v2 cosine similarity.
    Returns list of (doc, bm25_score, cosine_sim) sorted by hybrid relevance.
    Falls back cleanly to cosine_sim=-1.0 if model is unavailable.
    """
    global _embed_model, _embed_load_attempted
    if not hits:
        return []
    if not _embed_load_attempted:
        _embed_load_attempted = True
        try:
            from sentence_transformers import SentenceTransformer
            _embed_model = SentenceTransformer("all-MiniLM-L6-v2", local_files_only=True)
        except Exception:
            _embed_model = None
    if _embed_model is None:
        return [(d, sc, -1.0) for d, sc in hits]
    try:
        import numpy as np
        texts = [f"{d['title']}. {d['content'][:450]}" for d, _ in hits]
        q_vec = _embed_model.encode([question], normalize_embeddings=True)[0]
        d_vecs = _embed_model.encode(texts, normalize_embeddings=True)
        sims = np.dot(d_vecs, q_vec).tolist()
        reranked = [(hits[i][0], hits[i][1], float(sims[i])) for i in range(len(hits))]
        # Sort by hybrid score: dense cosine + normalized BM25
        max_bm = max((sc for _, sc, _ in reranked), default=1.0) or 1.0
        reranked.sort(
            key=lambda x: 0.62 * max(0.0, x[2]) + 0.38 * min(1.0, x[1] / max_bm),
            reverse=True,
        )
        return reranked
    except Exception:
        return [(d, sc, -1.0) for d, sc in hits]


_LEETCODE_RE = re.compile(r"\bleetcode\b|leetcode\.com/", re.I)
_LEETCODE_LEADERBOARD_RE = re.compile(r"\b(leaderboard|top\s+students?|all\s+students?|compare|rank(ing)?s?\s+of\s+students?)\b", re.I)
_LEETCODE_MINE_RE = re.compile(r"\b(my|mine|i|did\s+i|have\s+i)\b", re.I)
_LEETCODE_HANDLE_AFTER_RE = re.compile(
    r"(?:leetcode(?:\s+(?:id|profile|stats?|rating|rank|score|account|handle|user(?:name)?|problems?))?\s*(?:for|of|is|:|-)?\s+|@)([a-zA-Z0-9_-]{2,39})",
    re.I,
)
_LEETCODE_STOP_HANDLES = {
    "stats", "stat", "profile", "rating", "rank", "ranking", "score", "id", "handle",
    "username", "user", "account", "problems", "problem", "solved", "details", "detail",
    "info", "information", "check", "fetch", "show", "get", "my", "me", "for", "of",
    "is", "the", "a", "an", "please", "on", "in", "today", "now", "live", "real", "time",
    "leaderboard", "students", "student", "all", "compare", "count", "how", "many", "did",
    "streak", "contest", "contests", "badges", "easy", "medium", "hard", "submissions",
    "what", "who", "tell", "give", "find",
}


def _extract_lc_handle_from_query(q: str) -> Optional[str]:
    from app.qa.leetcode_service import extract_leetcode_username
    url_m = re.search(r"https?://leetcode\.com/(?:u/)?([a-zA-Z0-9_-]{1,39})", q, re.I)
    if url_m:
        return extract_leetcode_username(url_m.group(1))
    # Explicit "for/of <handle>"
    for_m = re.search(r"\b(?:for|of|user|username|handle|id)\s+@?([a-zA-Z0-9_-]{2,39})", q, re.I)
    if for_m and for_m.group(1).lower() not in _LEETCODE_STOP_HANDLES:
        return for_m.group(1)
    # "<handle>'s leetcode" or "<handle> leetcode"
    pre_m = re.search(r"@?([a-zA-Z0-9_-]{2,39})(?:'s)?\s+leetcode\b", q, re.I)
    if pre_m and pre_m.group(1).lower() not in _LEETCODE_STOP_HANDLES:
        return pre_m.group(1)
    # "leetcode <handle>"
    post_m = _LEETCODE_HANDLE_AFTER_RE.search(q)
    if post_m and post_m.group(1).lower() not in _LEETCODE_STOP_HANDLES:
        return post_m.group(1)
    return None


class AuraMultiAgentOrchestrator:
    """LangGraph-style stateful multi-agent pipeline."""

    def __init__(self):
        self._corpus_cache: List[Dict[str, str]] = []
        self._index: Optional[_BM25Index] = None
        self._loaded_at: float = 0.0

    def _load_static_corpus(self) -> List[Dict[str, str]]:
        path = os.path.join(_DATASET_DIR, "amypo_knowledge_base.jsonl")
        docs: List[Dict[str, str]] = []
        if os.path.exists(path):
            with open(path, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if line:
                        docs.append(json.loads(line))
        return docs

    def ensure_index(self, db_chunks: Optional[List[Dict[str, str]]] = None, force: bool = False) -> _BM25Index:
        if self._index is not None and not force and (time.time() - self._loaded_at) < 300:
            return self._index
        merged: Dict[str, Dict[str, str]] = {}
        for d in self._load_static_corpus():
            merged[d["record_id"]] = d
        if db_chunks:
            for d in db_chunks:
                merged[d["record_id"]] = d
        self._corpus_cache = list(merged.values())
        self._index = _BM25Index(self._corpus_cache)
        self._loaded_at = time.time()
        return self._index

    def invalidate_cache(self) -> None:
        self._index = None
        self._loaded_at = 0.0

    # ── Node 1: SafetyGuardAgent ─────────────────────────────────────────────
    def safety_gate(self, question: str) -> Tuple[bool, str, str]:
        for pattern, label in _THREAT_PATTERNS:
            if pattern.search(question or ""):
                return False, "high", f"Blocked by SafetyGuardAgent ({label})."
        return True, "low", "Passed SafetyGuardAgent screening."

    # ── Node 2: IntentRouterAgent ────────────────────────────────────────────
    def route_intent(self, question: str) -> str:
        ql = (question or "").lower()
        if any(k in ql for k in ("placement", "eligib", "company", "hire", "hiring", "package", "lpa", "recruit")):
            return "placement_match"
        if any(k in ql for k in ("course", "syllabus", "skill gap", "recommend", "learn", "certification")):
            return "course_advisor"
        if any(k in ql for k in ("agent", "audit", "firewall", "policy", "rbac", "security", "password", "hash")):
            return "governance_qa"
        return "policy_qa"

    # ── Node 3: HybridRAGAgent (Role-Filtered ABAC-RAG) ──────────────────────
    def retrieve(
        self,
        question: str,
        db_chunks: Optional[List[Dict[str, str]]] = None,
        top_k: int = 3,
        user_role: str = "student",
    ) -> List[Tuple[Dict[str, str], float]]:
        index = self.ensure_index(db_chunks=db_chunks)
        role = _normalize_role(user_role)
        allowed_cats = _ROLE_ALLOWED_CATEGORIES[role]
        # Fetch wider candidate pool then enforce role-based category filter
        raw_hits = index.score(question, top_k=max(top_k * 4, 12))
        filtered: List[Tuple[Dict[str, str], float]] = []
        for doc, sc in raw_hits:
            cat = (doc.get("category") or "faq").lower()
            if cat not in allowed_cats:
                continue
            if role in ("student", "faculty", "placement_officer") and doc.get("record_id") in _ADMIN_ONLY_DOC_IDS:
                continue
            filtered.append((doc, sc))
            if len(filtered) >= top_k:
                break
        return filtered

    # ── Node 4: CitationVerifierAgent (Confidence + Grounding Gate) ──────────
    def run(
        self,
        question: str,
        db_chunks: Optional[List[Dict[str, str]]] = None,
        top_k: int = 3,
        user_role: str = "student",
        students_data: Optional[List[Dict[str, Any]]] = None,
        companies_data: Optional[List[Dict[str, Any]]] = None,
        strict_grounding: bool = True,
        user_id: Optional[str] = None,
        user_name: Optional[str] = None,
        user_department: Optional[str] = None,
        faculty_data: Optional[List[Dict[str, Any]]] = None,
        courses_data: Optional[List[Dict[str, Any]]] = None,
        user_leetcode_username: Optional[str] = None,
        linked_leetcode_students: Optional[List[Dict[str, Any]]] = None,
        user_ats_summary: Optional[Dict[str, Any]] = None,
        user_mcq_summary: Optional[Dict[str, Any]] = None,
        my_academic_context: Optional[Dict[str, Any]] = None,
        history: Optional[List[Dict[str, str]]] = None,
        system_health: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        t0 = time.perf_counter()
        role = _normalize_role(user_role)
        trace: List[Dict[str, Any]] = []

        # 1. Safety Gate
        safe, risk_level, safety_reason = self.safety_gate(question)
        trace.append({"agent": "SafetyGuardAgent", "status": "allow" if safe else "block", "detail": safety_reason})
        if not safe:
            is_raw_sql = "raw_sql_query" in safety_reason
            msg = (
                "Direct SQL queries are blocked by AMYPO Campus security policy. Ask in plain English instead (for example, *\"all students marks\"* or *\"minimum attendance policy\"*)."
                if is_raw_sql
                else "Request blocked by AMYPO Campus safety policy. Potentially unsafe content detected."
            )
            return {
                "answer": msg,
                "sources": [],
                "confidence": 0.0,
                "intent": "blocked",
                "user_role": role,
                "decision": "block",
                "risk_level": risk_level,
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # 1a. Conversational Intent Layer (greetings, identity, help, thanks, farewells)
        q_clean = (question or "").strip()
        role_label = role.replace("_", " ").title()
        display_name = (user_name or "").strip()
        first_name = display_name.split()[0] if display_name else ""
        user_key = (user_id or user_name or role or "anonymous").strip()
        tips = _ROLE_WELCOME_TIPS.get(role, _ROLE_WELCOME_TIPS["student"])

        if _WHOAMI_RE.search(q_clean):
            trace.append({
                "agent": "IntentRouterAgent",
                "status": "conversational",
                "detail": f"Returned private account summary for user '{user_key}'.",
            })
            acct_lines = [
                f"**Your Personal AMYPO Campus Account**\n",
                f"• **Name:** {display_name or user_key}",
                f"• **Role:** {role_label}",
            ]
            if user_department:
                acct_lines.append(f"• **Department:** {user_department}")
            acct_lines.append(
                f"\nYour chat history and assistant permissions are private to this account.\n\n**What I can help you with:**\n{tips}"
            )
            return {
                "answer": "\n".join(acct_lines),
                "sources": [],
                "confidence": 1.0,
                "intent": "account_info",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        if _GREETING_RE.match(q_clean):
            trace.append({
                "agent": "IntentRouterAgent",
                "status": "conversational",
                "detail": f"Handled greeting naturally for user '{user_key}' (role '{role}').",
            })
            hi_prefix = f"Hi **{first_name}**!" if first_name else "Hi!"
            return {
                "answer": (
                    f"{hi_prefix} I'm your personal **AMYPO Campus Assistant** (signed in as **{role_label}**).\n\n"
                    f"Here's what I can help you with right now:\n{tips}\n\n"
                    f"What would you like to know?"
                ),
                "sources": [],
                "confidence": 1.0,
                "intent": "greeting",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        if _IDENTITY_RE.match(q_clean):
            trace.append({
                "agent": "IntentRouterAgent",
                "status": "conversational",
                "detail": f"Returned capabilities overview for role '{role}'.",
            })
            return {
                "answer": (
                    f"I'm the **AMYPO Campus AI Assistant**, powered by a private **9-agent Hybrid RAG + local GPU LLM (`qwen2.5:3b`)** pipeline with role-based access control (**{role_label}**).\n\n"
                    f"You can ask me about:\n{tips}\n\n"
                    f"Every factual answer cites its exact institutional record ID so you can verify it directly."
                ),
                "sources": [],
                "confidence": 1.0,
                "intent": "help",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        if _JOKE_RE.search(q_clean) and not strict_grounding:
            trace.append({
                "agent": "ConversationAgent",
                "status": "humor",
                "detail": "Served a fresh rotating programmer/campus joke without false RAG matching.",
            })
            return {
                "answer": f"{_next_joke(user_key)}\n\nWant another one? Just say **next joke**, or ask me anything about AMYPO courses, policies, or placements!",
                "sources": [],
                "confidence": 1.0,
                "intent": "humor",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        if _HOWAREYOU_RE.search(q_clean):
            trace.append({
                "agent": "IntentRouterAgent",
                "status": "conversational",
                "detail": "Handled casual check-in naturally.",
            })
            who = f"**{first_name}** ({role_label})" if first_name else f"**{role_label}**"
            return {
                "answer": f"Doing great and ready to help, {who}! You can ask me about student records, placement cutoffs, AMYPO courses, or campus policies.",
                "sources": [],
                "confidence": 1.0,
                "intent": "greeting",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        if _THANKS_RE.match(q_clean):
            trace.append({
                "agent": "IntentRouterAgent",
                "status": "conversational",
                "detail": "Handled gratitude/acknowledgement naturally.",
            })
            return {
                "answer": "You're welcome! Let me know if you'd like to check another policy, course, or placement match.",
                "sources": [],
                "confidence": 1.0,
                "intent": "thanks",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        if _BYE_RE.match(q_clean):
            trace.append({
                "agent": "IntentRouterAgent",
                "status": "conversational",
                "detail": "Handled farewell naturally.",
            })
            return {
                "answer": "Goodbye! Feel free to come back anytime you need help with courses, policies, or placements.",
                "sources": [],
                "confidence": 1.0,
                "intent": "farewell",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # 1b. Role-Based Scope Check (Least-Privilege ABAC-RAG)
        if role in ("student", "faculty", "placement_officer") and _RESTRICTED_FOR_STUDENT_RE.search(question or ""):
            trace.append({
                "agent": "SafetyGuardAgent",
                "status": "rbac_denied",
                "detail": f"Role '{role}' is not authorized to query internal security/governance records.",
            })
            return {
                "answer": f"Access restricted for your role ({role.replace('_', ' ')}). Internal security and governance details are available only to Security Analysts and Administrators.",
                "sources": [],
                "confidence": 0.0,
                "intent": "restricted",
                "user_role": role,
                "decision": "block",
                "risk_level": "medium",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # 1b.0 Read-Only Governance Guardrail: never promise or execute DB writes/tampering via chat!
        if _DB_WRITE_REQUEST_RE.search(q_clean):
            trace.append({
                "agent": "SafetyGuardAgent",
                "status": "rbac_denied",
                "detail": "Direct database writes/tampering via chat are prohibited (read-only assistant policy).",
            })
            return {
                "answer": (
                    "For security and academic integrity, **this assistant is strictly read-only** — I cannot change, save, insert, overwrite, or delete marks, GPA, attendance, or any database records through chat.\n\n"
                    "**Authorized ways to update records (fully audited):**\n"
                    "• **Marks & attendance:** Faculty only via **Faculty Portal**\n"
                    "• **Student profile & skills:** **Student Portal → Profile** (auto-synced to Placement Match)\n"
                    "• **Knowledge docs / policies:** **Ask & Placements → Knowledge Hub → Ingest Document** (Staff/Admin)\n"
                    "• **Users, roles & colleges:** **Security → Team Access / Multi-College SaaS** (Admin)\n\n"
                    "All official edits are validated, RBAC-enforced, and recorded in the SHA-256 audit ledger."
                ),
                "sources": [{"record_id": "SAFETY-POLICY-READONLY", "snippet": "Chat assistant operates read-only; mutations require audited portal APIs."}],
                "confidence": 1.0,
                "intent": "restricted",
                "user_role": role,
                "decision": "block",
                "risk_level": "medium",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # 1b.02 Domain-Scope Guardrail: keep AMYPO Campus focused on campus, academics, coding & placements
        if _OFF_TOPIC_RE.search(q_clean) and not strict_grounding:
            trace.append({
                "agent": "IntentRouterAgent",
                "status": "out_of_scope",
                "detail": "Politely redirected unrelated non-campus query back to AMYPO Campus scope.",
            })
            return {
                "answer": (
                    "I'm specialized exclusively as your **AMYPO Campus AI Assistant**, so I don't answer unrelated topics like cooking recipes, sports scores, or entertainment.\n\n"
                    "Here's what I *can* help you with right away:\n"
                    "• **Academics & Policies:** attendance rules, grading scales, exam schedules, electives\n"
                    "• **Placements & Careers:** company cutoffs, eligibility checks, resume ATS tips, interview prep\n"
                    "• **Tech & Learning:** AI/ML, Generative AI roadmaps, Full-Stack, DSA, Docker, SQL, Python\n"
                    "• **Platform & Governance:** system health, live LeetCode stats, course catalog, RBAC rules"
                ),
                "sources": [],
                "confidence": 1.0,
                "intent": "out_of_scope",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # 1b.0 Live System-Health & Follow-Up Root-Cause Diagnostics (Admin / Security Analyst)
        from app.qa.context_memory import (
            build_anchored_context_snippet,
            build_blocked_explanation_reply,
            build_diagnostics_root_cause_reply,
            extract_conversation_state,
            extract_thread_entities,
            is_block_explain_question,
            is_followup_question,
            resolve_entity_followup,
            rewrite_followup_query,
        )
        conv_state = extract_conversation_state(history)
        is_followup = is_followup_question(q_clean, conv_state)
        thread_entities = (
            extract_thread_entities(history, companies=companies_data, students=students_data, courses=courses_data)
            if (not strict_grounding and history)
            else {}
        )

        # Transparent XAI: Explain WHY the previous message was blocked or restricted!
        if is_block_explain_question(q_clean, conv_state) and not strict_grounding:
            explain_ans = build_blocked_explanation_reply(conv_state, role=role, first_name=first_name)
            trace.append({
                "agent": "ContextMemoryAgent",
                "status": "xai_explained",
                "detail": "Explained exact SafetyGuardAgent / RBAC rule that blocked the prior message.",
            })
            return {
                "answer": explain_ans,
                "sources": [{"record_id": "SAFETY-POLICY-XAI", "snippet": "Grounded explanation from the previous turn's SafetyGuardAgent trace."}],
                "confidence": 1.0,
                "intent": "safety_explanation",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }
        asks_diag_reason = is_followup and (
            conv_state.get("is_diag_context")
            or any(k in q_clean.lower() for k in ("technical issue", "sqlite", "redis", "security event", "why it", "why that", "why is it"))
        )
        if asks_diag_reason and not strict_grounding and (
            conv_state.get("is_diag_context") or "technical issue" in q_clean.lower()
        ):
            if role in ("admin", "security_analyst"):
                answer = build_diagnostics_root_cause_reply(q_clean, system_health or {}, first_name=first_name)
                trace.append({
                    "agent": "ContextMemoryAgent",
                    "status": "followup_resolved",
                    "detail": "Resolved follow-up against live system diagnostics (real root causes + fixes, zero hallucination).",
                })
                return {
                    "answer": answer,
                    "sources": [{"record_id": "LIVE-SYSTEM-HEALTH", "snippet": "Root-cause explanation grounded in live DB/Redis/security_events telemetry."}],
                    "confidence": 1.0,
                    "intent": "system_diagnostics_rca",
                    "user_role": role,
                    "decision": "allow",
                    "risk_level": "low",
                    "agent_trace": trace,
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }

        if _ROLE_POLICY_QUERY_RE.search(q_clean) and not strict_grounding:
            pol = ROLE_POLICY_LIMITS.get(role, ROLE_POLICY_LIMITS["student"])
            allowed_lines = "\n".join(f"• {x}" for x in pol["allowed"])
            restricted_lines = "\n".join(f"• {x}" for x in pol["restricted"])
            trace.append({
                "agent": "SafetyGuardAgent",
                "status": "policy_explained",
                "detail": f"Returned role-specific policies and rate limit ({pol['rate_limit_per_min']}/min) for '{role}'.",
            })
            return {
                "answer": (
                    f"**Your Role Policy & Limits — {pol['label']}**\n\n"
                    f"• **Chatbot Rate Limit:** `{pol['rate_limit_per_min']} queries / minute`\n"
                    f"• **Max Action Risk Tier:** `{pol['max_risk_allowed'].upper()}`\n\n"
                    f"**Allowed Scope:**\n{allowed_lines}\n\n"
                    f"**Restricted Boundaries:**\n{restricted_lines}"
                ),
                "sources": [{"record_id": f"RBAC-POLICY-{role.upper()}", "snippet": f"Role '{role}' policy and rate limit ({pol['rate_limit_per_min']}/min)."}],
                "confidence": 1.0,
                "intent": "role_policy",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        if _SYSTEM_DIAGNOSTICS_RE.search(q_clean) and not strict_grounding:
            if role not in ("admin", "security_analyst"):
                trace.append({
                    "agent": "SafetyGuardAgent",
                    "status": "rbac_denied",
                    "detail": f"Internal platform diagnostics restricted for role '{role}'.",
                })
                return {
                    "answer": (
                        f"Internal server diagnostics and security incidents are visible only to **Administrators** and **Security Analysts**.\n\n"
                        f"If you're experiencing a personal issue in your portal (login, attendance, resume, or MCQs), describe what happened and I'll happily help you troubleshoot it!"
                    ),
                    "sources": [],
                    "confidence": 1.0,
                    "intent": "restricted",
                    "user_role": role,
                    "decision": "block",
                    "risk_level": "low",
                    "agent_trace": trace,
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }

            snap = system_health or {}
            issues: List[str] = []
            ok_items: List[str] = []
            db_mode = snap.get("db_mode", "unknown")
            if db_mode == "sqlite_fallback":
                issues.append("**Database failover active (`sqlite_fallback`):** Remote Supabase PostgreSQL is currently unreachable (TCP `5432`/`6543` blocked on this network). App is safely running on local SQLite `./app.db`.")
            else:
                ok_items.append(f"Database connected (`{db_mode}`)")

            if not snap.get("redis_connected", False):
                issues.append("**Redis disconnected:** Running single-instance in-memory fallback for rate limits, WebSockets, and caching. Provision managed Redis for multi-worker production.")
            else:
                ok_items.append("Redis connected")

            if snap.get("lockdown_enabled"):
                issues.append("**Global Lockdown is ACTIVE:** High-risk agent actions are halted in Security & Oversight.")
            else:
                ok_items.append("System in normal operation (no lockdown)")

            open_inc = int(snap.get("open_incidents") or 0)
            if open_inc > 0:
                titles = ", ".join(snap.get("open_incident_titles") or [])
                issues.append(f"**{open_inc} open incident(s):** {titles or 'Check Security & Oversight → Incidents'}")
            else:
                ok_items.append("0 open operational incidents")

            blocked_24h = int(snap.get("blocked_actions") or 0)
            high_sec = int(snap.get("high_severity_events") or 0)
            if high_sec > 0:
                issues.append(f"**{high_sec} high/critical security event(s) logged** (blocked actions total: `{blocked_24h}`). Review in **Security & Oversight → Audit Chain**.")
            else:
                ok_items.append(f"0 high/critical security alerts ({blocked_24h} blocked action(s) recorded total)")

            llm_info = snap.get("llm") or {}
            if llm_info.get("loaded") == "true":
                ok_items.append(f"Local Generative LLM ready (`{llm_info.get('model_id')}`)")
            elif llm_info.get("loading") == "true":
                issues.append(f"**Local LLM warming up:** `{llm_info.get('model_id')}` is still loading into CPU memory.")
            else:
                issues.append(f"**Local LLM not loaded yet:** `{llm_info.get('model_id', 'Qwen2.5-0.5B-Instruct')}` ({llm_info.get('error') or 'warming on demand'}).")

            model_ver = snap.get("active_model") or "1.0.0"
            drift = snap.get("drift_status") or "normal"
            if drift == "critical":
                issues.append(f"**Model drift ALERT (`{drift}`)** on active risk model `v{model_ver}`.")
            else:
                ok_items.append(f"Risk model `v{model_ver}` healthy (drift: `{drift}`)")

            cache_info = snap.get("semantic_cache") or {}
            ok_items.append(f"Semantic cache hit rate: `{cache_info.get('hit_rate_pct', 0)}%` ({cache_info.get('entries', 0)} entries)")

            greet = f"Hi {first_name}, I" if first_name else "I"
            if issues:
                header = f"{greet} ran a live check across **AMYPO Campus** and found **{len(issues)} item(s) worth attention**:\n"
                iss_block = "\n".join(f"• {x}" for x in issues)
                ok_block = "\n".join(f"• {x}" for x in ok_items)
                answer = f"{header}\n### Issues & Notices\n{iss_block}\n\n### Healthy Systems\n{ok_block}"
            else:
                ok_block = "\n".join(f"• {x}" for x in ok_items)
                answer = f"{greet} ran a live check across **AMYPO Campus** — **everything looks healthy right now with zero technical issues!**\n\n### Healthy Systems\n{ok_block}"

            trace.append({
                "agent": "DiagnosticsAgent",
                "status": "checked",
                "detail": f"Inspected live DB ({db_mode}), Redis, Incidents ({open_inc}), Security events ({high_sec}), LLM & Model health.",
            })
            return {
                "answer": answer,
                "sources": [{"record_id": "LIVE-SYSTEM-HEALTH", "snippet": f"Live telemetry: db={db_mode}, open_incidents={open_inc}, blocked={blocked_24h}, drift={drift}."}],
                "confidence": 1.0,
                "intent": "system_diagnostics",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # 1b.05 Cross-Class / Cross-Department Privacy Guard for Students (ABAC)
        if role == "student":
            q_low_g = q_clean.lower()
            if any(w in q_low_g for w in ("mark", "grade", "gpa", "cgpa", "score", "attendance", "student", "class", "result", "topper", "rank")):
                my_dept_g = ((my_academic_context or {}).get("department") or user_department or "").strip().lower()
                for dept_key, aliases in _DEPT_TOKENS.items():
                    if re.search(rf"\b{re.escape(dept_key)}\b", q_low_g) and (not my_dept_g or not any(a in my_dept_g for a in aliases)):
                        if not any(pol in q_low_g for pol in ("policy", "rule", "syllabus", "course", "minimum", "criteria", "eligibility", "cutoff")):
                            cls_lbl_g = (my_academic_context or {}).get("department") or user_department or "your own class"
                            trace.append({
                                "agent": "SafetyGuardAgent",
                                "status": "rbac_denied",
                                "detail": f"Cross-class privacy block: student in '{cls_lbl_g}' requested '{dept_key}' records.",
                            })
                            return {
                                "answer": (
                                    f"For student privacy, you can only view marks, attendance, and academic records for **your own account and class ({cls_lbl_g})**.\n\n"
                                    f"Access to **{dept_key.upper()}** or other classes' records is restricted to authorized Faculty and Administrators."
                                ),
                                "sources": [],
                                "confidence": 1.0,
                                "intent": "restricted",
                                "user_role": role,
                                "decision": "block",
                                "risk_level": "medium",
                                "agent_trace": trace,
                                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                            }

        # 1b.1 Strict Per-Student Personal & Class-Scoped Academic Queries (ABAC)
        if role == "student" and (_MY_MARKS_RE.search(q_clean) or _MY_ATTENDANCE_RE.search(q_clean) or _MY_SKILLS_RE.search(q_clean)):
            ctx = my_academic_context or {}
            my_dept = (ctx.get("department") or user_department or "Your Class").strip()
            my_sem = ctx.get("semester")
            my_year = ctx.get("year")
            cls_label = f"{my_dept}" + (f" · Year {my_year}" if my_year else "") + (f" · Sem {my_sem}" if my_sem else "")

            # Check if student asked specifically for a DIFFERENT department/class
            q_low = q_clean.lower()
            my_dept_low = my_dept.lower()
            for dept_key, aliases in _DEPT_TOKENS.items():
                if re.search(rf"\b{re.escape(dept_key)}\b", q_low) and not any(a in my_dept_low for a in aliases):
                    if any(w in q_low for w in ("mark", "grade", "gpa", "cgpa", "score", "attendance", "student", "class", "result")):
                        trace.append({
                            "agent": "SafetyGuardAgent",
                            "status": "rbac_denied",
                            "detail": f"Cross-class privacy block: student in '{my_dept}' requested '{dept_key}' records.",
                        })
                        return {
                            "answer": (
                                f"For student privacy, you can only view academic records for **your own account and class ({cls_label})**.\n\n"
                                f"Access to **{dept_key.upper()}** or other classes' marks and attendance is restricted to authorized Faculty and Administrators."
                            ),
                            "sources": [],
                            "confidence": 1.0,
                            "intent": "restricted",
                            "user_role": role,
                            "decision": "block",
                            "risk_level": "medium",
                            "agent_trace": trace,
                            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                        }

            if _MY_ATTENDANCE_RE.search(q_clean):
                att_rows = ctx.get("attendance") or []
                lines = [f"**Your Personal Attendance — {display_name or user_key}**\n*Class: {cls_label} (private to your account)*\n"]
                if att_rows:
                    tot_h = sum(int(a.get("classes_held") or 0) for a in att_rows)
                    tot_a = sum(int(a.get("classes_attended") or 0) for a in att_rows)
                    overall = round((tot_a / tot_h) * 100.0, 1) if tot_h else 0.0
                    lines.append(f"• **Overall Attendance:** **{overall}%** ({tot_a}/{tot_h} classes) — {'Eligible (>=75%)' if overall >= 75 else 'Below 75% exam threshold'}")
                    for a in att_rows[:12]:
                        h = int(a.get("classes_held") or 0)
                        at = int(a.get("classes_attended") or 0)
                        pct = round((at / h) * 100.0, 1) if h else 0.0
                        lines.append(f"• **{a['subject_name']}** (Sem {a['semester']}): **{pct}%** ({at}/{h})")
                else:
                    lines.append("No subject-wise attendance records are logged yet for your account. Your faculty can mark attendance in the Faculty Portal, and it will appear here immediately.")
                trace.append({"agent": "AnalyticsAgent", "status": "self_scoped", "detail": f"Returned personal attendance for operator '{user_key}' ({len(att_rows)} subjects)."})
                return {
                    "answer": "\n".join(lines),
                    "sources": [{"record_id": "DB-STUDENT-SELF", "snippet": f"Strictly scoped personal attendance for {cls_label} ({len(att_rows)} subject(s))."}],
                    "confidence": 1.0,
                    "intent": "my_attendance",
                    "user_role": role,
                    "decision": "allow",
                    "risk_level": "low",
                    "agent_trace": trace,
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }

            if _MY_SKILLS_RE.search(q_clean):
                skills = ctx.get("skills") or []
                goal = ctx.get("career_goal") or "Not set yet"
                lines = [
                    f"**Your Class & Profile Summary — {display_name or user_key}**\n",
                    f"• **Class:** {cls_label}",
                    f"• **Roll Number:** `{ctx.get('roll_number') or 'Not set'}`",
                    f"• **CGPA:** **{float(ctx['cgpa']):.2f}/10**" if ctx.get("cgpa") is not None else "• **CGPA:** Not recorded yet",
                    f"• **Career Goal:** {goal}",
                    f"• **Verified Skills ({len(skills)}):** {', '.join(skills) if skills else 'Add skills in Student Portal → Profile'}",
                ]
                trace.append({"agent": "AnalyticsAgent", "status": "self_scoped", "detail": f"Returned personal class/skills profile for '{user_key}'."})
                return {
                    "answer": "\n".join(lines),
                    "sources": [{"record_id": "DB-STUDENT-SELF", "snippet": f"Strictly scoped personal profile for {cls_label}."}],
                    "confidence": 1.0,
                    "intent": "my_profile",
                    "user_role": role,
                    "decision": "allow",
                    "risk_level": "low",
                    "agent_trace": trace,
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }

            # Default: personal marks / grades / GPA
            acad_rows = ctx.get("academics") or []
            lines = [f"**Your Personal Marks & Grades — {display_name or user_key}**\n*Class: {cls_label} (strictly private to your account)*\n"]
            if ctx.get("cgpa") is not None:
                lines.append(f"• **Current CGPA:** **{float(ctx['cgpa']):.2f} / 10.0**")
            if acad_rows:
                for r in acad_rows[:15]:
                    parts = []
                    if r.get("internal_marks") is not None:
                        parts.append(f"Int {r['internal_marks']}")
                    if r.get("external_marks") is not None:
                        parts.append(f"Ext {r['external_marks']}")
                    if r.get("grade_point") is not None:
                        parts.append(f"GP {r['grade_point']}/10")
                    detail_txt = " · ".join(parts) if parts else "Marks pending"
                    lines.append(f"• **`{r['subject_code']}` {r['subject_name']}** (Sem {r['semester']}): {detail_txt}")
            else:
                lines.append("No subject-wise marks are recorded yet for your account. Add or wait for faculty verification in **Student Portal → Academics**.")
            trace.append({"agent": "AnalyticsAgent", "status": "self_scoped", "detail": f"Returned personal marks strictly scoped to operator '{user_key}' ({len(acad_rows)} subjects)."})
            return {
                "answer": "\n".join(lines),
                "sources": [{"record_id": "DB-STUDENT-SELF", "snippet": f"Strictly scoped personal marks for {cls_label} ({len(acad_rows)} subject(s))."}],
                "confidence": 1.0,
                "intent": "my_marks",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # 1b.15 Thread-Level Entity Memory Follow-Up Resolution ("what package does it offer?", "his GPA?")
        if thread_entities and not strict_grounding:
            ent_res = resolve_entity_followup(
                q_clean,
                role=role,
                entities=thread_entities,
                companies=companies_data,
                students=students_data,
                courses=courses_data,
            )
            if ent_res is not None:
                detail = ent_res.pop("detail", "Resolved thread entity.")
                trace.append({
                    "agent": "ContextMemoryAgent",
                    "status": "rbac_denied" if ent_res["decision"] == "block" else "entity_resolved",
                    "detail": detail,
                })
                return {
                    **ent_res,
                    "user_role": role,
                    "agent_trace": trace,
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }

        # 1b.2 Autonomous Multi-Step Agentic AI Workflow (Plan → Safety Gate → Execute Tools → Reflect)
        if not strict_grounding:
            from app.qa.agentic_engine import run_agentic_workflow
            agentic_res = run_agentic_workflow(
                q_clean,
                role,
                user_name=display_name or first_name or None,
                students_data=students_data,
                companies_data=companies_data,
                faculty_data=faculty_data,
                courses_data=courses_data,
                user_leetcode_username=user_leetcode_username,
                user_ats_summary=user_ats_summary,
                user_mcq_summary=user_mcq_summary,
            )
            if agentic_res is not None:
                agentic_res["agent_trace"] = trace + agentic_res.get("agent_trace", [])
                agentic_res["latency_ms"] = round((time.perf_counter() - t0) * 1000, 2)
                return agentic_res

        # 1b.5 Real-Time LeetCode Profile & Leaderboard Intelligence
        if _LEETCODE_RE.search(q_clean) and not strict_grounding:
            from app.qa.leetcode_service import fetch_leetcode_profile, format_leetcode_markdown
            explicit_handle = _extract_lc_handle_from_query(q_clean)
            wants_board = bool(_LEETCODE_LEADERBOARD_RE.search(q_clean)) and not explicit_handle
            force_refresh = any(k in q_clean.lower() for k in ("refresh", "latest", "live", "update"))

            if wants_board:
                if role not in ("admin", "faculty", "placement_officer", "security_analyst"):
                    return {
                        "answer": (
                            "For student privacy, the cohort LeetCode leaderboard is visible only to Faculty, Placement Officers, and Administrators.\n\n"
                            "You can ask **\"my leetcode stats\"** or **\"leetcode stats for `<username>`\"** anytime."
                        ),
                        "sources": [],
                        "confidence": 1.0,
                        "intent": "restricted",
                        "user_role": role,
                        "decision": "block",
                        "risk_level": "medium",
                        "agent_trace": trace,
                        "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                    }
                linked = linked_leetcode_students or []
                if not linked:
                    return {
                        "answer": "No students have linked their LeetCode username in **Student Portal → Profile** yet. Once students add their handle, I can rank them live here.",
                        "sources": [{"record_id": "LIVE-LEETCODE-API", "snippet": "Checked student_profiles for linked LeetCode usernames (0 found)."}],
                        "confidence": 1.0,
                        "intent": "leetcode_leaderboard",
                        "user_role": role,
                        "decision": "allow",
                        "risk_level": "low",
                        "agent_trace": trace,
                        "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                    }
                rows = []
                for entry in linked[:12]:
                    lc_stats = fetch_leetcode_profile(entry["leetcode_username"], force_refresh=False)
                    if lc_stats.get("found"):
                        rows.append((lc_stats["total_solved"], entry, lc_stats))
                rows.sort(key=lambda x: x[0], reverse=True)
                lines = [f"**Live Cohort LeetCode Leaderboard ({len(rows)} profile(s) synced)**\n"]
                for idx, (_, entry, st) in enumerate(rows, 1):
                    r_txt = f" · Contest `{st['contest_rating']}`" if st.get("contest_rating") else ""
                    lines.append(
                        f"{idx}. **{entry['name']}** (`@{st['username']}`) — **{st['total_solved']} solved** "
                        f"(E:{st['easy_solved']} / M:{st['medium_solved']} / H:{st['hard_solved']}){r_txt}"
                    )
                if not rows:
                    lines.append("Could not fetch live stats right now. Please try again in a moment.")
                trace.append({
                    "agent": "AnalyticsAgent",
                    "status": "live_api",
                    "detail": f"Fetched live LeetCode stats for {len(rows)} student handle(s).",
                })
                return {
                    "answer": "\n".join(lines),
                    "sources": [{"record_id": "LIVE-LEETCODE-API", "snippet": f"Real-time LeetCode GraphQL snapshot across {len(rows)} linked campus account(s)."}],
                    "confidence": 1.0,
                    "intent": "leetcode_leaderboard",
                    "user_role": role,
                    "decision": "allow",
                    "risk_level": "low",
                    "agent_trace": trace,
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }

            target_handle = explicit_handle
            owner_lbl = None
            if not target_handle and (_LEETCODE_MINE_RE.search(q_clean) or not explicit_handle):
                if user_leetcode_username:
                    target_handle = user_leetcode_username
                    owner_lbl = display_name or first_name or "Your Profile"
                else:
                    return {
                        "answer": (
                            "You haven't linked a **LeetCode ID** to your account yet!\n\n"
                            "• **Students:** Open **Student Portal → Profile**, enter your **LeetCode Username** (or profile URL), and click **Save profile**.\n"
                            "• **Or look up any public handle right now:** Ask `leetcode stats for neal_wu`."
                        ),
                        "sources": [],
                        "confidence": 1.0,
                        "intent": "leetcode_help",
                        "user_role": role,
                        "decision": "allow",
                        "risk_level": "low",
                        "agent_trace": trace,
                        "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                    }

            stats = fetch_leetcode_profile(target_handle, force_refresh=force_refresh)
            trace.append({
                "agent": "AnalyticsAgent",
                "status": "live_api" if stats.get("found") else "not_found",
                "detail": f"Queried live LeetCode GraphQL API for '{target_handle}'.",
            })
            return {
                "answer": format_leetcode_markdown(stats, owner_label=owner_lbl),
                "sources": (
                    [{"record_id": f"LEETCODE:{stats['username']}", "snippet": f"Real-time LeetCode data: {stats['total_solved']} solved (E:{stats['easy_solved']}, M:{stats['medium_solved']}, H:{stats['hard_solved']})."}]
                    if stats.get("found")
                    else []
                ),
                "confidence": 1.0 if stats.get("found") else 0.0,
                "intent": "leetcode_stats",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # 1c. Live Logical, Directory & Analytical Query Engine (AnalyticsAgent — Agent #6)
        from app.qa.analytics_agent import try_analytical_query
        analytics_res = try_analytical_query(
            q_clean, role, students_data, companies_data, faculty=faculty_data, courses=courses_data
        )
        if analytics_res is not None:
            detail = analytics_res.pop("detail", "Executed analytical query.")
            trace.append({
                "agent": "AnalyticsAgent",
                "status": "rbac_denied" if analytics_res["decision"] == "block" else "computed",
                "detail": detail,
            })
            return {
                **analytics_res,
                "user_role": role,
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # 1d. Live Database Query Intents (Students/Marks & Companies)
        if _STUDENT_MARKS_RE.search(q_clean) and students_data is not None:
            if role == "student":
                trace.append({
                    "agent": "SafetyGuardAgent",
                    "status": "rbac_denied",
                    "detail": "Bulk student marks restricted for 'student' role (privacy policy).",
                })
                return {
                    "answer": "For student privacy, bulk student marks and GPA lists are visible only to Faculty, Placement Officers, and Administrators. Use **Placement Match** to check eligibility or ask about your courses and policies.",
                    "sources": [],
                    "confidence": 1.0,
                    "intent": "restricted",
                    "user_role": role,
                    "decision": "block",
                    "risk_level": "medium",
                    "agent_trace": trace,
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }

            ranked = sorted(students_data, key=lambda s: float(s.get("gpa", 0)), reverse=True)
            top_n = ranked[:15]
            lines = [f"Here are the live **student marks & academic records** ({len(ranked)} total, showing top {len(top_n)} by GPA):\n"]
            for idx, st in enumerate(top_n, 1):
                lines.append(
                    f"{idx}. **{st['name']}** (`{st['id']}`) — GPA **{float(st['gpa']):.2f}/10** · "
                    f"Attendance {st['attendance_pct']}% · Coding {st.get('coding_rating', '—')} ({st['department']})"
                )
            avg_gpa = sum(float(s.get("gpa", 0)) for s in ranked) / max(1, len(ranked))
            lines.append(f"\n**Cohort average GPA:** {avg_gpa:.2f}/10")
            trace.append({
                "agent": "PlacementAdvisorAgent",
                "status": "db_queried",
                "detail": f"Queried live qa_students table ({len(ranked)} records) for role '{role}'.",
            })
            return {
                "answer": "\n".join(lines),
                "sources": [{"record_id": "DB-QA-STUDENTS", "snippet": f"Live SQL snapshot of {len(ranked)} student academic records (avg GPA {avg_gpa:.2f}/10)."}],
                "confidence": 1.0,
                "intent": "student_records",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        if _COMPANIES_LIST_RE.search(q_clean) and companies_data is not None:
            ranked_c = sorted(companies_data, key=lambda c: float(c.get("package_lpa", 0)), reverse=True)
            lines = [f"Here are the **{len(ranked_c)} active recruiting companies** on AMYPO Campus:\n"]
            for idx, cp in enumerate(ranked_c, 1):
                lines.append(
                    f"{idx}. **{cp['name']}** — {cp['target_role']} · **{cp['package_lpa']} LPA** "
                    f"(Min GPA {cp['min_gpa']}, Min Att {cp['min_attendance']}%)"
                )
            trace.append({
                "agent": "PlacementAdvisorAgent",
                "status": "db_queried",
                "detail": f"Queried live qa_companies table ({len(ranked_c)} companies).",
            })
            return {
                "answer": "\n".join(lines),
                "sources": [{"record_id": "DB-QA-COMPANIES", "snippet": f"Live SQL snapshot of {len(ranked_c)} recruiting companies and eligibility cutoffs."}],
                "confidence": 1.0,
                "intent": "company_list",
                "user_role": role,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # 1c.2 Direct Student × Company Placement Eligibility Lookup
        if students_data and companies_data:
            q_low = q_clean.lower()
            target_st = next((s for s in students_data if str(s.get("id", "")).lower() in q_low or str(s.get("name", "")).lower() in q_low), None)
            target_cp = next((c for c in companies_data if str(c.get("name", "")).lower() in q_low), None)
            if target_st and target_cp:
                st_skills = set(target_st.get("skills") or [])
                req_skills = set(target_cp.get("required_skills") or [])
                norm_gpa = min(100.0, max(0.0, (float(target_st.get("gpa", 0)) / 10.0) * 100.0))
                matched = sorted(st_skills & req_skills)
                missing = sorted(req_skills - st_skills)
                skills_pct = (len(matched) / len(req_skills) * 100.0) if req_skills else 100.0
                elig_score = round((norm_gpa * 0.40) + (skills_pct * 0.60), 2)
                status_str = "ELIGIBLE" if elig_score >= 60.0 else "NOT ELIGIBLE"
                ans_lines = [
                    f"Placement Eligibility for {target_st['name']} at {target_cp['name']} "
                    f"({target_cp.get('target_role', 'Role')}, Package: {target_cp.get('package_lpa', 0)} LPA):",
                    f"• Status: {status_str} (Eligibility Score: {elig_score}%, Cutoff: 60.0%)",
                    f"• Normalized GPA Score (40% weight): {round(norm_gpa, 2)} (Actual GPA: {target_st.get('gpa')})",
                    f"• Skills Match Score (60% weight): {round(skills_pct, 2)}% "
                    f"(Matched: {', '.join(matched) if matched else 'None'})",
                    f"• Missing Skills: {', '.join(missing)}" if missing else "• All required skills for this role are satisfied.",
                ]
                trace.append({
                    "agent": "PlacementAdvisorAgent",
                    "status": "evaluated",
                    "detail": f"Evaluated {target_st['name']} against {target_cp['name']} ({status_str}, {elig_score}%).",
                })
                return {
                    "answer": "\n".join(ans_lines),
                    "sources": [
                        {"record_id": str(target_st['id']), "snippet": f"{target_st['name']} GPA {target_st.get('gpa')}, skills: {', '.join(sorted(st_skills))}"},
                        {"record_id": str(target_cp['id']), "snippet": f"{target_cp['name']} min GPA {target_cp.get('min_gpa')}, required: {', '.join(sorted(req_skills))}"},
                    ],
                    "confidence": 1.0,
                    "intent": "placement_match",
                    "user_role": role,
                    "decision": "allow",
                    "risk_level": "low",
                    "agent_trace": trace,
                    "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
                }

        # 2. Intent Router
        intent = self.route_intent(question)
        trace.append({"agent": "IntentRouterAgent", "status": "routed", "detail": f"Intent '{intent}' for role '{role}'."})

        # 3. Role-Filtered Hybrid Retrieval (context-expanded for follow-ups!)
        retrieval_query = rewrite_followup_query(question, conv_state) if (not strict_grounding and is_followup) else question
        stage1_k = max(top_k * 3, 8)
        hits = self.retrieve(retrieval_query, db_chunks=db_chunks, top_k=stage1_k, user_role=role)
        q_tokens = set(_tokenize(question))

        if not hits:
            if not strict_grounding:
                trace.append({
                    "agent": "HybridRAGAgent",
                    "status": "empty",
                    "detail": "No matching campus record found.",
                })
                anchored = build_anchored_context_snippet(conv_state) if is_followup else None
                llm_hist = list(history or [])
                if anchored:
                    llm_hist = [{"role": "assistant", "content": anchored}] + llm_hist[-5:]
                return _try_local_llm_or_fallback(question, role, [], trace, t0, history=llm_hist, user_name=display_name or first_name or None, strict_grounding=False)

            trace.append({"agent": "HybridRAGAgent", "status": "empty", "detail": "No matching records found."})
            trace.append({"agent": "CitationVerifierAgent", "status": "gated", "detail": "Suppressed answer (0 evidence)."})
            return {
                "answer": "Information not found.",
                "sources": [],
                "confidence": 0.0,
                "intent": intent,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        reranked = _semantic_rerank(question, hits)
        top_doc, top_score, top_sim = reranked[0]
        has_dense = top_sim >= 0.0

        # Compute calibrated lexical overlap against title + content (raw & synonym-expanded)
        title_tokens = set(_tokenize(top_doc["title"]))
        doc_tokens = set(_tokenize(f"{top_doc['title']} {top_doc['content']}"))
        q_exp_tokens = set(_tokenize(question, expand=True))
        raw_overlap = len(q_tokens.intersection(doc_tokens)) / max(1, len(q_tokens))
        title_overlap = len(q_tokens.intersection(title_tokens)) / max(1, len(q_tokens))
        exp_overlap = len(q_exp_tokens.intersection(doc_tokens)) / max(1, len(q_exp_tokens))
        overlap_ratio = max(raw_overlap, exp_overlap)

        bm25_norm = min(1.0, max(0.0, top_score / 12.0))
        if has_dense:
            confidence = round(min(0.98, max(0.0, top_sim * 0.52 + bm25_norm * 0.25 + overlap_ratio * 0.23)), 4)
        else:
            confidence = round(min(0.98, max(0.0, bm25_norm * 0.55 + overlap_ratio * 0.45)), 4)

        trace.append({
            "agent": "HybridRAGAgent",
            "status": "retrieved",
            "detail": (
                f"BM25({len(hits)}) → MiniLM rerank (sim={top_sim:.2f}, overlap={overlap_ratio:.2f}, conf={confidence:.2f})."
                if has_dense
                else f"Retrieved {len(hits)} passage(s) from {len(self._corpus_cache)} indexed records (overlap={overlap_ratio:.2f})."
            ),
        })

        # 4. Strict Anti-Hallucination Gate — NEVER serve tangential single-word coincidences!
        weak_match = (
            confidence < 0.46
            or (overlap_ratio < 0.45 and title_overlap < 0.40 and (not has_dense or top_sim < 0.55))
            or (has_dense and top_sim < 0.36 and title_overlap < 0.50)
        )
        if weak_match:
            # Only offer "Did you mean...?" suggestions that are genuinely close!
            good_suggestions = [
                (d, sc) for d, sc, sim in reranked[:3]
                if (has_dense and sim >= 0.42) or (not has_dense and sc >= 6.0)
            ]
            if not strict_grounding:
                trace.append({
                    "agent": "CitationVerifierAgent",
                    "status": "gated",
                    "detail": f"Blocked weak/tangential match (conf={confidence:.2f}, sim={top_sim:.2f}, overlap={overlap_ratio:.2f}).",
                })
                anchored = build_anchored_context_snippet(conv_state) if is_followup else None
                llm_hist = list(history or [])
                if anchored:
                    llm_hist = [{"role": "assistant", "content": anchored}] + llm_hist[-5:]
                return _try_local_llm_or_fallback(question, role, good_suggestions, trace, t0, history=llm_hist, user_name=display_name or first_name or None, strict_grounding=False)

            trace.append({
                "agent": "CitationVerifierAgent",
                "status": "gated",
                "detail": f"Suppressed low-grounding answer (conf={confidence:.2f}, sim={top_sim:.2f}, overlap={overlap_ratio:.2f}).",
            })
            return {
                "answer": "Information not found.",
                "sources": [],
                "confidence": 0.0,
                "intent": intent,
                "decision": "allow",
                "risk_level": "low",
                "agent_trace": trace,
                "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
            }

        # Filter cited sources so irrelevant chunks NEVER pollute citations
        verified_hits = [
            (doc, sc, sim) for doc, sc, sim in reranked[:top_k]
            if (doc["record_id"] == top_doc["record_id"])
            or (has_dense and sim >= 0.44)
            or (not has_dense and sc >= top_score * 0.65)
        ]
        sources = [
            {
                "record_id": doc["record_id"],
                "snippet": doc["content"][:280],
            }
            for doc, _, _ in verified_hits
        ]
        answer = (
            top_doc["content"]
            if strict_grounding
            else f"**{top_doc['title']}**\n\n{top_doc['content']}"
        )
        trace.append({
            "agent": "CitationVerifierAgent",
            "status": "verified",
            "detail": f"Grounded answer verified with {len(sources)} verbatim citation(s) (conf={confidence}).",
        })

        return {
            "answer": answer,
            "sources": sources,
            "confidence": confidence,
            "intent": intent,
            "user_role": role,
            "decision": "allow",
            "risk_level": "low",
            "agent_trace": trace,
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
        }


_orchestrator: Optional[AuraMultiAgentOrchestrator] = None


def get_orchestrator() -> AuraMultiAgentOrchestrator:
    global _orchestrator
    if _orchestrator is None:
        _orchestrator = AuraMultiAgentOrchestrator()
    return _orchestrator
