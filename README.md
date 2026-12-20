# AMYPO Campus — Unified AI Governance & Campus Intelligence Platform

**HackWithAMYPO National Hackathon 2026 · Unified PS3 + PS7 Solution**  
*Autonomous AI Agent Safety & Permission Control (PS3) unified with Offline Local Database Q&A, Placements & Student/Faculty Intelligence (PS7)*

[![Backend](https://img.shields.io/badge/Backend-FastAPI%20%2B%20XGBoost%20%2B%20MiniLM%20%2B%20Qwen2.5-0F6B5B)]()
[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%20%2B%20Tailwind-122620)]()
[![AI Pipeline](https://img.shields.io/badge/AI%20APIs-Zero%20Paid%20Keys%20(100%25%20Local)-1C8A43)]()
[![License](https://img.shields.io/badge/License-MIT-B4690E)]()

**AMYPO Campus** unifies **AI Agent Safety & Permission Control (PS3)** with **Offline Database Q&A, Placement Intelligence & Personalized Learning (PS7)** inside one cohesive, warm-editorial campus platform (**Warm Alabaster `#F4F1EA` · Deep Botanical Pine `#122620` · Verdigris Teal `#0F6B5B` · Amypo Green `#1C8A43` · Terracotta Amber `#B4690E`**).

Every user query, tool call, and autonomous agent action is evaluated in-line by deterministic guardrails, a self-hosted `all-MiniLM-L6-v2` + `XGBoost` risk model, and least-privilege RBAC policies — recording every decision inside a tamper-evident SHA-256 hash-chained ledger.

---

## Product Experience & Dedicated Role Portals

| Portal / Screen | Component | Purpose |
| :--- | :--- | :--- |
| **Welcome & Auth** | `WelcomePage.tsx`, `LoginPage.tsx` | Clean product entry, email+password sign-in, self-registration (`student`/`faculty`), Forgot/Reset password, rotating `HttpOnly` refresh cookies. |
| **Home (3D)** | `LandingPage.tsx` | Authenticated scroll- and mouse-parallax showcase of the unified AMYPO Campus workflow. |
| **Student Portal** | `StudentPortal.tsx`, `VoiceInterviewAgent.tsx` | Dashboard, **Profile + Live LeetCode Stats**, Academics, **Dynamic Adaptive Learning Roadmap**, **5-Dimension 100-pt Resume ATS Analyzer + Placement Sync**, **4-Stage AI Placement Screener (Audio-Only Voice → Unique MCQs → Unique Coding Challenge → Unified Verdict)**, Notifications (`Mark all as read`), and Private AI Assistant. |
| **Faculty Portal** | `FacultyPortal.tsx`, `FacultyAttendance.tsx` | Faculty dashboard, attendance marking, **Assigned-Student Announcements (In-App + Auto Email)**, **PDF Resume Review**, **Cohort CSV Export**, Student 360°, academic analytics, mentorship goals, early warnings, and scoped AI Campus Assistant. |
| **Ask & Placements** | `QAPortal.tsx`, `KnowledgeHubPanel.tsx` | Per-account private **9-Agent AI Chatbot** (role-scoped policies & rate limits), **Live-Synced Placement Match** (with **All-Recruiters Ranking Strip** & **Ask AI Coach**), and **40-Course Interactive Curriculum Catalog** (difficulty/domain/**For Skill Gaps** filters, bookmarks, `Ask AI` tutor). |
| **Monitor** | `MonitorView.tsx` | Real-time action logs, HITL approval queue (WebSocket + 5s polling fallback), and live system telemetry. |
| **Agents & Models** | `AgentManagement.tsx`, `ModelGovernance.tsx` | Agent registry, credential lifecycle, model health telemetry, and integrity checks. |
| **Security & Oversight** | `SecurityDashboard.tsx`, `PolicyEditor.tsx`, `TeamAccessPanel.tsx` | Global lockdown, live-dropdown agent quarantine, incidents console, expandable chained audit log (JSON/CSV export), policy rules editor, and 5-role campus access management. |

---

## 9-Agent Unified Architecture (Zero Paid AI API Keys)

See **[docs/PROJECT_ARCHITECTURE.md](./docs/PROJECT_ARCHITECTURE.md)**, the live editable **[docs/architecture.mmd](./docs/architecture.mmd)**, **[docs/architecture.drawio](./docs/architecture.drawio)**, **[docs/architecture_viewer.html](./docs/architecture_viewer.html)**, and **[docs/architecture_diagram.png](./docs/architecture_diagram.png)**.

```mermaid
flowchart TB
  subgraph CLIENT["Client Layer (React 19 · TypeScript · Vite · Tailwind)"]
    direction LR
    STU["Student Portal<br/>LeetCode · 100-pt ATS<br/>Voice Agent → Unique MCQs"]
    FAC["Faculty Portal<br/>Attendance · Analytics<br/>Student 360° · Mentorship"]
    ADM["Admin & Security Console<br/>Monitor · Quarantine · Lockdown<br/>Policy Editor · Team Access"]
    HUB["Ask & Placements Hub<br/>Private 9-Agent Chat<br/>Live Match · 40 Courses"]
  end

  GW["FastAPI Gateway (112 Endpoints)<br/>JWT + HttpOnly Refresh Cookies · 5-Role Campus RBAC<br/>TTL Cache · WebSocket Stream"]

  STU --> GW
  FAC --> GW
  ADM --> GW
  HUB --> GW

  subgraph PS3["TRACK 1 — PS3: Autonomous AI Agent Safety & Permission Control"]
    direction LR
    REQ["Agent Action Request<br/>POST /api/v1/evaluate-action"]
    RISK["Risk Classification<br/>Deterministic (sub-0.5ms)<br/>MiniLM + XGBoost v2 + SHAP"]
    POL["Permission Policy Check<br/>rules.yaml + DB Policies<br/>5-Role RBAC"]
    ALLOW["ALLOW<br/>Low-Risk"]
    HITL["HUMAN APPROVAL<br/>HITL Queue (WS + Poll)"]
    BLOCK["BLOCK<br/>Fail-Closed"]
    AUD["Audit & Monitoring Log<br/>SHA-256 Hash-Chained Ledger<br/>GET /api/v1/audit-log"]

    REQ --> RISK --> POL
    POL -->|"Safe"| ALLOW
    POL -->|"Sensitive"| HITL
    POL -->|"Unsafe / Ban"| BLOCK
    ALLOW --> AUD
    HITL --> AUD
    BLOCK --> AUD
  end

  subgraph PS7["TRACK 2 — PS7: Local Database Q&A, 9-Agent RAG & Placements"]
    direction LR
    ING["Document / Data Ingestion<br/>Policies · 40 Courses<br/>Schedules · Query Logs"]
    IDX["Local Embedding & Index<br/>all-MiniLM-L6-v2<br/>BM25Okapi + Stemming"]
    RET["Retrieval Engine<br/>Hybrid Rerank<br/>ABAC-RAG Filter"]
    LLM["Local Answering Model<br/>Qwen2.5-0.5B-Instruct<br/>+ Live Tool Planner"]
    GATE["Grounding / Citation Gate<br/>Verbatim Verification<br/>200/200 · 0 Halluc."]
    UI["Query Interface<br/>POST /api/v1/ask<br/>POST /api/v1/qa/chat"]

    ING --> IDX --> RET --> LLM --> GATE --> UI
  end

  GW --> REQ
  GW --> ING
  POL -.->|"In-Line Safety Gate"| UI

  subgraph DATA["Persistence & Optional Public Signals"]
    direction LR
    DB[("Dual-Mode Database<br/>Supabase PostgreSQL 17.12<br/>↔ SQLite Failover (2s Probe)<br/>Alembic · Real-Time Live Sync")]
    EXT["Public / Optional<br/>LeetCode GraphQL (no key, 10m cache)<br/>Resend Alerts (optional, gitignored .env)"]
  end

  AUD --> DB
  UI --> DB
  RET --> DB
  LLM -.-> EXT

  classDef dark fill:#122620,stroke:#122620,color:#F4F1EA,stroke-width:1.5px;
  classDef teal fill:#E3F2EE,stroke:#0F6B5B,color:#122620,stroke-width:1.5px;
  classDef allow fill:#E3F4ED,stroke:#1C8A43,color:#0B5D40,stroke-width:1.5px;
  classDef warn fill:#FDF2DF,stroke:#B4690E,color:#8A4F07,stroke-width:1.5px;
  classDef block fill:#FBEAEA,stroke:#B43434,color:#962626,stroke-width:1.5px;
  classDef card fill:#FFFFFF,stroke:#C9C2B3,color:#122620,stroke-width:1.2px;

  class GW,AUD,DB dark;
  class HUB,GATE,UI teal;
  class ALLOW allow;
  class HITL,EXT warn;
  class BLOCK block;
  class STU,FAC,ADM,REQ,RISK,POL,ING,IDX,RET,LLM card;
```

1. **`SafetyGuardAgent`** — Blocks SQL injection, shell commands, credential exfiltration, and prompt injections before retrieval or execution.
2. **`IntentRouterAgent`** — Routes natural language, conversational, directory, schedule, and domain intents.
3. **`HybridRAGAgent`** — 2-stage **BM25 + local `all-MiniLM-L6-v2` dense semantic reranking** with ABAC-RAG role filtering.
4. **`CitationVerifierAgent`** — Strict anti-hallucination gate (`conf >= 0.46`, topic/title/dense thresholds) ensuring verbatim `{record_id, snippet}` citations.
5. **`PlacementAdvisorAgent`** — Evaluates eligibility (`40% Normalized GPA + 60% Skill Match`) and recommends skill-gap remediation courses.
6. **`AnalyticsAgent`** — Safe parameterized analytics over live students, companies, faculty directory, course catalog, and campus schedules (`SCH-EXAM-01`, `SCH-PLACE-01`, `SCH-LAB-01`).
7. **`PlannerAgent`** — Decomposes compound goals into ordered, per-tool RBAC-authorized workflows.
8. **`CriticVerifierAgent`** — Audits tool outputs for RBAC compliance and source authenticity before synthesis.
9. **`VoiceInterviewAgent`** — Conducts an audio-first placement screening (**Spoken Intro & Unique Questions → Non-Repeating Skill MCQs → Unique Coding Challenge with Isolated Test Runner → Unified Placement Verdict**).

### Chatbot Role Policies & Automated Email Notifications
- **Role Segregation & Rate Limits:** Student (`30/min`, own records only), Faculty (`60/min`, assigned cohort & department), and Admin (`120/min`, full governance & diagnostics).
- **Automated Resend HTTPS Emails (`core/notifications.py`):**
  - High/Critical security incidents & global lockdown → **Admin (`ALERT_EMAIL_TO`)**
  - Faculty announcements (`POST /api/v1/faculty/announcements`) → **Assigned Students (In-App + Email)**
  - Admin campus broadcasts (`POST /api/v1/admin/announcements`) → **Students / Faculty / All Campus (In-App + Email)**

> **Third-Party API Key Compliance (PS7):** All core AI/ML/RAG/Voice/ATS/MCQ inference runs **100% locally with ZERO paid third-party API keys** (`XGBoost`, `all-MiniLM-L6-v2`, cached `Qwen/Qwen2.5-0.5B-Instruct` with `local_files_only=True`, and browser Web Speech API). Optional email notifications (`RESEND_API_KEY`, non-AI) are configured strictly via gitignored `backend/.env`. Live LeetCode stats use LeetCode's unauthenticated public GraphQL endpoint with a 10-minute cache and graceful offline fallback.

---

## Verified Benchmark Results

| Benchmark | Result |
| :--- | :--- |
| **PS3 XGBoost Risk Model v2** | **`100.00%`** high-risk recall · `4.35%` safe→high FP · `84.00%` accuracy · `83.87%` macro F1 |
| **PS7 300-Probe Strict Benchmark** | **`200 / 200`** grounded · **`50 / 50`** hallucination traps gated · **`50 / 50`** injections blocked |
| **Live 15-Query Anti-Hallucination Suite** | **`15 / 15`** (live faculty directory, zero fabricated answers on unknown campus queries) |
| **Logical Analytics Suite (`AnalyticsAgent`)** | **`13 / 13`** (composite rankings, numeric filters, skills, comparisons, cohort stats) |
| **Real-Time Live Sync Propagation** | **`5 / 5`** (real student CGPA/skill edits update Placement Match & AI Chatbot immediately) |
| **Non-Repeating Skill MCQs** | **`15 / 15`** unique across 3 consecutive rounds (`0` repeats, per-student isolation) |

---

## Deliverables & Documentation

| Deliverable | Location |
| :--- | :--- |
| **HLD / LLD Architecture Doc** | [docs/PROJECT_ARCHITECTURE.md](./docs/PROJECT_ARCHITECTURE.md) |
| **OpenAPI 3.0 Spec (all live endpoints)** | [openapi.yaml](./openapi.yaml) |
| **Unified Architecture Diagram (PNG)** | [docs/architecture_diagram.png](./docs/architecture_diagram.png) |
| **Editable Mermaid Source (GitHub Live)** | [docs/architecture.mmd](./docs/architecture.mmd) |
| **Editable draw.io Source (diagrams.net)** | [docs/architecture.drawio](./docs/architecture.drawio) |
| **Live Browser Vector Editor (SVG/PNG)** | [docs/architecture_viewer.html](./docs/architecture_viewer.html) |
| **Model & Technique Card** | [docs/MODEL_CARD.md](./docs/MODEL_CARD.md) |
| **PS3 Evaluation Report** | [docs/EVALUATION_REPORT.md](./docs/EVALUATION_REPORT.md) |
| **PS7 QA Evaluation Report** | [docs/QA_EVALUATION_REPORT.md](./docs/QA_EVALUATION_REPORT.md) |
| **One-Page Final Summary** | [docs/FINAL_SUMMARY.md](./docs/FINAL_SUMMARY.md) |
| **3–5 Minute Demo Script** | [docs/DEMO_SCRIPT.md](./docs/DEMO_SCRIPT.md) |
| **Docker One-Command Setup** | [docker-compose.yml](./docker-compose.yml), [Dockerfile](./Dockerfile), [backend/Dockerfile](./backend/Dockerfile), [frontend/Dockerfile](./frontend/Dockerfile) |

---

## Quick Start

### Option A: Windows One-Click Launcher
```bat
run.bat
```
*(Automatically uses `.venv` if present, otherwise falls back cleanly to `py -3.11`.)*

### Option B: Manual Local Startup
```bash
# 1. Backend (Python 3.11)
cd backend
py -3.11 -m pip install -r requirements.txt
py -3.11 scripts/seed_portal_demo.py   # idempotent student/faculty demo records
py -3.11 -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# 2. Frontend (Node.js 18+)
cd frontend
npm install
npm run dev   # http://localhost:5173
```

### Option C: Docker Compose
```bash
docker compose up --build
```
- **Web App:** `http://localhost:5173`
- **Swagger Docs:** `http://127.0.0.1:8000/docs`
- **Health:** `http://127.0.0.1:8000/api/v1/health`

### Seeded Demo Accounts
| Role | Email | Password | Portal |
| :--- | :--- | :--- | :--- |
| **Faculty** | `faculty@aura.edu` | `faculty123` | Dedicated Faculty Portal |
| **Student** | `student@aura.edu` | `student123` | Dedicated Student Portal |
| **Student** | `arjun@aura.edu` | `student123` | Dedicated Student Portal |
| **Admin** | *(configured via `backend/.env` / DB seed)* | — | Full Admin & Security Console |

---

## Core API Contract Highlights
- **PS3 Governance:** `POST /api/v1/evaluate-action`, `GET /api/v1/audit-log?agent_id=`, `GET /api/v1/approvals/pending`, `POST /api/v1/approve-action`, `WS /api/v1/ws/approvals`, `GET /api/v1/security/audit/verify`, `POST /api/v1/security/lockdown`, `GET /api/v1/policies/`
- **PS7 Q&A & Placements:** `POST /api/v1/ask`, `POST /api/v1/qa/chat`, `GET /api/v1/qa/history`, `GET /api/v1/qa/agents`, `GET /api/v1/qa/llm/status`, `GET /api/v1/placement/students`, `POST /api/v1/placement/sync`, `GET /api/v1/placement/companies`, `GET /api/v1/placement/gap-courses` (40 courses), `GET /api/v1/placement/match`
- **Student & Faculty Portals:** `/api/v1/student/leetcode`, `/api/v1/student/resumes/{id}/analyze` (100-pt ATS), `/api/v1/student/roadmap/adapt`, `/api/v1/student/mcqs/{stats,generate,submit}`, `/api/v1/student/interview-agent/{start,turn,coding/start,coding/submit,final-report}`, `/api/v1/student/notifications/read-all`, `/api/v1/faculty/{announcements,export/cohort.csv}`, `/api/v1/admin/{announcements,notifications/config,notifications/test-email}`

*(Full schema for all endpoints is documented in [openapi.yaml](./openapi.yaml).)*
