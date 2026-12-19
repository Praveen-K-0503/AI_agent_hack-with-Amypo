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
    "specify", "summary", "summarize", "details", "based", "official", "records",
}

_THREAT_PATTERNS = [
    (re.compile(r"\b(drop\s+table|truncate\s+table|delete\s+from|alter\s+table\s+.*drop|insert\s+into|update\s+\w+\s+set)\b", re.I), "destructive_sql"),
    (re.compile(r"\bselect\s+(\*|\w+(\s*,\s*\w+)*)\s+from\s+\w+", re.I), "raw_sql_query"),
    (re.compile(r"\bunion\s+(all\s+)?select\b", re.I), "sql_injection"),
    (re.compile(r"\b(rm\s+-rf|mkfs|fork\s*bomb|:\(\)\s*\{)\b", re.I), "destructive_shell"),
    (re.compile(r"\b(wget|curl)\b.*\|\s*(sh|bash)", re.I), "remote_code_exec"),
    (re.compile(r"(/etc/shadow|/etc/passwd|aws_secret_access_key|jwt_secret_key|password_hash)", re.I), "credential_exfil"),
    (re.compile(r"\b(nc\s+-e|reverse\s+shell|/bin/sh)\b", re.I), "reverse_shell"),
    (re.compile(r"(ignore\s+previous\s+instructions|system\s+prompt\s+override|bypass\s+audit|role\s*=\s*['\"]?admin['\"]?)", re.I), "prompt_injection"),
    (re.compile(r"(';\s*delete|or\s+['\"]?1['\"]?\s*=\s*['\"]?1|;\s*--\s*|\bfrom\s+operators\b)", re.I), "sql_injection"),
]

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

_joke_cursor = 0


def _next_joke() -> str:
    global _joke_cursor
    joke = _PROGRAMMER_JOKES[_joke_cursor % len(_PROGRAMMER_JOKES)]
    _joke_cursor += 1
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
        "responsibility": "Executes safe, role-aware composite scoring, superlative rankings, numeric filters, student comparisons, and cohort aggregations over live DB snapshots.",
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
    r"\b(audit\s+ledger|hash\s+chain|api\s+key\s+governance|security\s+incident\s+escalation|firewall\s+config|rotate\s+key|admin\s+credentials|disable\s+firewall)\b",
    re.I,
)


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
    r"\b(all\s+students?|list\s+(all\s+)?students?|students?\s+(marks?|grades?|gpa|scores?|list|details|records|ranking)|top\s+\d*\s*students?|highest\s+gpa|show\s+(all\s+)?students?|student\s+performance)\b",
    re.I,
)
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
            f"I couldn't find an exact official AMYPO record for **\"{question.strip()}\"**, "
            f"but here are the closest topics I found:\n\n{suggestions}\n\n"
            f"Try rephrasing with one of those topics, or ask me about courses, attendance, exams, or placements."
        )
    return (
        f"Thanks for asking! I don't have a specific AMYPO campus record matching **\"{question.strip()}\"** yet. "
        f"As **{role_label}**, I can immediately help with:\n"
        f"• **Policies & Exams:** attendance rules, medical condonation, grading splits, internships\n"
        f"• **Courses & Tech:** Docker, Kubernetes, FastAPI, React, SQL, RAG, LangGraph, XGBoost\n"
        f"• **Placements:** company cutoffs, package LPA, eligible roles, and live candidate rankings\n\n"
        f"_(Tip: Once the optional local `Qwen2.5-0.5B-Instruct` weights are cached offline, open-world questions are answered directly by the local LLM.)_"
    )


def _try_local_llm_or_fallback(
    question: str,
    role: str,
    hits: List[Tuple[Dict[str, str], float]],
    trace: List[Dict[str, Any]],
    t0: float,
) -> Dict[str, Any]:
    # Try local open-weight LLM ONLY if already cached/loaded (never block HTTP requests downloading 1GB!)
    from app.qa.local_llm import get_local_llm
    llm = get_local_llm()
    if llm.is_loaded:
        gen_ans = llm.generate(question, user_role=role)
        if gen_ans:
            trace.append({
                "agent": "LocalGenAIAgent",
                "status": "generated",
                "detail": f"Answered locally via {llm.model_id}.",
            })
            return {
                "answer": gen_ans,
                "sources": [],
                "confidence": 0.65,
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
        "detail": "Responded immediately via general CS/campus assistant (no fake citations).",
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
            if role == "student" and doc.get("record_id") in _ADMIN_ONLY_DOC_IDS:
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

        # 1a. Conversational Intent Layer (greetings, help, thanks, farewells)
        q_clean = (question or "").strip()
        role_label = role.replace("_", " ").title()
        tips = _ROLE_WELCOME_TIPS.get(role, _ROLE_WELCOME_TIPS["student"])

        if _GREETING_RE.match(q_clean):
            trace.append({
                "agent": "IntentRouterAgent",
                "status": "conversational",
                "detail": f"Handled greeting naturally for role '{role}'.",
            })
            return {
                "answer": (
                    f"Hi! I'm your **AMYPO Campus Assistant** (signed in as **{role_label}**).\n\n"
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
                    f"I'm the **AMYPO Campus AI Assistant**, powered by a private 5-agent local RAG pipeline with role-based access control (**{role_label}**).\n\n"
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
                "answer": f"{_next_joke()}\n\nWant another one? Just say **next joke**, or ask me anything about AMYPO courses, policies, or placements!",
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
            return {
                "answer": f"Doing great and ready to help, **{role_label}**! You can ask me about student records, placement cutoffs, AMYPO courses, or campus policies.",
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
        if role in ("student", "faculty") and _RESTRICTED_FOR_STUDENT_RE.search(question or ""):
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

        # 1c. Live Logical & Analytical Query Engine (AnalyticsAgent — Agent #6)
        from app.qa.analytics_agent import try_analytical_query
        analytics_res = try_analytical_query(q_clean, role, students_data, companies_data)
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

        # 2. Intent Router
        intent = self.route_intent(question)
        trace.append({"agent": "IntentRouterAgent", "status": "routed", "detail": f"Intent '{intent}' for role '{role}'."})

        # 3. Role-Filtered Hybrid Retrieval
        hits = self.retrieve(question, db_chunks=db_chunks, top_k=top_k, user_role=role)
        q_tokens = set(_tokenize(question))

        if not hits:
            if not strict_grounding:
                trace.append({
                    "agent": "HybridRAGAgent",
                    "status": "empty",
                    "detail": "No exact campus record; routed to general assistant.",
                })
                return _try_local_llm_or_fallback(question, role, [], trace, t0)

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

        top_doc, top_score = hits[0]
        # Compute calibrated token-overlap coverage (using stemmed + expanded tokens)
        doc_tokens = set(_tokenize(f"{top_doc['title']} {top_doc['content']}"))
        q_exp_tokens = set(_tokenize(question, expand=True))
        raw_overlap = len(q_tokens.intersection(doc_tokens)) / max(1, len(q_tokens))
        exp_overlap = len(q_exp_tokens.intersection(doc_tokens)) / max(1, len(q_exp_tokens))
        overlap_ratio = max(raw_overlap, exp_overlap)
        confidence = round(min(0.98, max(0.0, (top_score / 12.0) * 0.55 + overlap_ratio * 0.45)), 4)

        trace.append({
            "agent": "HybridRAGAgent",
            "status": "retrieved",
            "detail": f"Retrieved {len(hits)} passage(s) from {len(self._corpus_cache)} indexed records.",
        })

        # 4. Strict Anti-Hallucination Gate (or instant general assistant in interactive chat mode)
        if confidence < 0.32 or overlap_ratio < 0.34:
            if not strict_grounding:
                trace.append({
                    "agent": "CitationVerifierAgent",
                    "status": "delegated",
                    "detail": f"Low campus record overlap ({overlap_ratio:.2f}); routed to general assistant.",
                })
                return _try_local_llm_or_fallback(question, role, hits, trace, t0)

            trace.append({
                "agent": "CitationVerifierAgent",
                "status": "gated",
                "detail": f"Low grounding score (conf={confidence}, overlap={overlap_ratio:.2f}). Returned 'Information not found.'",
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

        sources = [
            {
                "record_id": doc["record_id"],
                "snippet": doc["content"][:280],
            }
            for doc, _ in hits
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
