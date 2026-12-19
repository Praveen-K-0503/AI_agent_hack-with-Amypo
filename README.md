# AURA — Campus Intelligence & Governance Platform

**HackWithAMYPO National Hackathon 2026 · Unified PS3 + PS7 Solution**  
*Autonomous AI Agent Safety & Permission Control (PS3) unified with Offline Database Q&A & Student Placement Intelligence (PS7)*

[![Backend](https://img.shields.io/badge/Backend-FastAPI%20%2B%20XGBoost%20%2B%20MiniLM-0F6B5B)]()
[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%20%2B%20Tailwind-122620)]()
[![External APIs](https://img.shields.io/badge/External%20APIs-Zero%20(100%25%20Local)-0F6B5B)]()
[![License](https://img.shields.io/badge/License-MIT-B4690E)]()

**AURA** (Autonomous Risk & Authorization) brings campus knowledge retrieval, student placement matching, and AI agent governance into a single local-first platform. Every user query and autonomous agent action is evaluated in-line by deterministic guardrails, a self-hosted `all-MiniLM-L6-v2` + `XGBoost` risk model, and declarative RBAC policies—routing sensitive operations to human reviewers in real time and recording every decision in a SHA-256 hash-chained audit ledger.

---

## Product Experience & Core Screens

Designed with a warm editorial palette (**Warm Alabaster `#F4F1EA` · Deep Botanical Pine `#122620` · Verdigris Teal `#0F6B5B` · Terracotta Amber `#B4690E`**):

| Screen | Component | Purpose |
| :--- | :--- | :--- |
| **Welcome** | `WelcomePage.tsx` | Public product entry with clean navigation to Sign in / Create account. |
| **Authentication** | `LoginPage.tsx` | Operator sign-in and self-registration (`analyst` / `viewer`) with collapsible demo accounts. |
| **Overview (3D)** | `LandingPage.tsx` | Authenticated scroll- and mouse-parallax 3D showcase of the unified AURA workflow. |
| **Ask & Placements** | `QAPortal.tsx` | Real-time conversational chatbot (`localStorage`-persisted threads, streaming reveal, collapsible citations, starter prompts) plus **Placement Match** and **Course Catalog** tabs. |
| **Monitor** | `MonitorView.tsx` | Live operational overview connected to audit logs, pending human approvals (WebSocket + 5s polling fallback), agent registry, model health, incidents, and security status. |
| **Agents** | `AgentManagement.tsx` | Manage registered AI agents, API keys, and role-based tool policies, including a Register Agent modal. |
| **Models** | `ModelGovernance.tsx` | Model version metadata, health telemetry, and evaluation metrics. |
| **Security** | `SecurityDashboard.tsx` | Audit ledger integrity verification, filterable security event log, and export controls. |

---

## System Architecture

See **[docs/PROJECT_ARCHITECTURE.md](./docs/PROJECT_ARCHITECTURE.md)** for full HLD/LLD documentation, Mermaid diagrams, ER schema, and API matrix.

### Unified Governance & Intelligence Pipeline

1. **Deterministic Guardrails (Pre-Filter Layer)**:
   - Evaluates input rules in `< 0.5 ms` to block destructive shell commands (`rm -rf`, fork bombs, reverse shells), database destruction (`DROP TABLE`, `TRUNCATE`), and credential harvesting (`/etc/shadow`, cloud IAM keys).
2. **Local ML Risk Engine (Zero Third-Party APIs)**:
   - Embeds serialized action payloads into 384-dimensional vectors with local `all-MiniLM-L6-v2`.
   - Classifies risk (`low`, `medium`, `high`) using a local `XGBoost` `multi:softprob` model.
   - Generates explainability via `shap.TreeExplainer` and parameter omission perturbation.
3. **Declarative RBAC Policy Engine**:
   - Evaluates agent role permissions from [`backend/app/policy/rules.yaml`](./backend/app/policy/rules.yaml).
4. **Human-in-the-Loop Pending Review Queue**:
   - Actions marked `require_human_approval` are queued and pushed over WebSocket (`ws://127.0.0.1:8000/api/v1/ws/approvals`) with an automatic **5-second polling fallback** in `useApprovalsWS.ts` so the Monitor queue stays synchronized even without Redis.
   - Reviewers can inspect context and approve or deny directly from the Monitor page.
   - *Note:* Live server JWT authentication is required to approve or deny requests; offline fallback `DEMO_SESSION` tokens are read-only and surface a clear inline notice.
5. **Tamper-Evident Audit Ledger**:
   - Evaluation events are sequentially SHA-256 hash-chained and verifiable via `/api/v1/security/audit/verify`.
6. **Offline Database Q&A & Placement Intelligence (PS7)**:
   - Grounded answers from local campus documents with verbatim `{record_id, snippet}` citations and continuous cosine-similarity confidence `[0.0, 1.0]`.
   - Out-of-scope queries return `"Information not found."` with empty sources and `confidence: 0.0`.
   - Eligibility scoring formula:
     $$\text{Eligibility} = \left(\left(\frac{\text{GPA}}{10.0} \times 100\right) \times 0.4\right) + (\text{Skills Match \%} \times 0.6)$$
   - Candidates scoring below `60%` automatically receive skill-gap remediation courses from the local catalog.

---

## Project Deliverables & Documentation

| Deliverable | File / Location | Status |
| :--- | :--- | :--- |
| **Source Code Repository** | [Repository Root](./) | Ready |
| **HLD / LLD Architecture Doc** | [docs/PROJECT_ARCHITECTURE.md](./docs/PROJECT_ARCHITECTURE.md) | Ready |
| **OpenAPI 3.0 Specification** | [openapi.yaml](./openapi.yaml) | Ready |
| **Architecture Diagram** | [docs/architecture_diagram.png](./docs/architecture_diagram.png) | Ready |
| **Model Card** | [docs/MODEL_CARD.md](./docs/MODEL_CARD.md) | Ready |
| **PS3 Evaluation Report** | [docs/EVALUATION_REPORT.md](./docs/EVALUATION_REPORT.md) | Ready |
| **PS7 QA Evaluation Report** | [docs/QA_EVALUATION_REPORT.md](./docs/QA_EVALUATION_REPORT.md) | Ready |
| **Docker Setup** | [docker-compose.yml](./docker-compose.yml), [backend/Dockerfile](./backend/Dockerfile), [frontend/Dockerfile](./frontend/Dockerfile) | Ready |
| **Demo Script & Summary** | [docs/DEMO_SCRIPT.md](./docs/DEMO_SCRIPT.md), [docs/FINAL_SUMMARY.md](./docs/FINAL_SUMMARY.md) | Ready |

---

## Quick Start

### Option A: Local Development (Recommended for Demo)

#### 1. Backend (Python 3.11)
```bash
cd backend
python -m pip install -r requirements.txt
# Ensure WebSocket support is installed for live approvals
python -m pip install websockets

# Windows PowerShell (if using Python 3.11 launcher explicitly):
py -3.11 -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

> **Local Notes:**
> - **Redis is optional in development (`ENV=development`)**: when Redis is not running locally, the backend gracefully bypasses Redis rate limiting/revocation and uses in-memory WebSocket broadcasting alongside frontend polling.
> - **First `/api/v1/ask` cold start**: the first query after server startup loads `all-MiniLM-L6-v2` lazily (can take >15s once); subsequent calls are fast.
> - **Python compatibility**: tested with Python 3.11, `numpy==1.26.4`, and `shap<0.47` (`0.46.0`).

#### 2. Frontend (Node.js 18+)
```bash
cd frontend
npm install
npm run dev
# Opens at http://localhost:5173
```

#### 3. Seed Simulated Agent Traffic (Optional)
```bash
python backend/scripts/seed_data.py
```

### Option B: Docker Compose
```bash
docker compose up --build
```
* **React App**: `http://localhost:5173`
* **Swagger Docs**: `http://localhost:8000/docs`
* **Approvals WebSocket**: `ws://localhost:8000/api/v1/ws/approvals`

---

## Demo & Operator Accounts

| Username | Password | Role | Notes |
| :--- | :--- | :--- | :--- |
| `admin` | `admin` | `admin` | Full access (including Pending Review approve/deny) |
| `judge` | `judge123` | `admin` | Full reviewer access |
| `demo` | `demo` | `viewer` | Read-only viewer |
| `student` | `student` | `student` | Student portal access |

---

## API Reference (Core Endpoints)

### Governance & Operations (PS3)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Service health (`model_ready`, `database`, `redis`, `authentication`) |
| `POST` | `/api/v1/evaluate-action` | Evaluate an agent action (`allow`, `require_human_approval`, or `block`) |
| `GET` | `/api/v1/audit-log` | Filterable audit log history |
| `GET` | `/api/v1/approvals/pending` | List pending human-in-the-loop review items |
| `POST` | `/api/v1/approve-action` | Approve or deny a pending review (JWT required) |
| `WS` | `/api/v1/ws/approvals` | Real-time approval event stream |
| `POST` | `/api/v1/operator/login` | Authenticate operator and issue JWT |
| `GET` | `/api/v1/operator/me` | Current operator profile |
| `GET` | `/api/v1/agents/` | List registered AI agents |
| `GET` | `/api/v1/models` & `/api/v1/models/health` | Model inventory and health telemetry |
| `GET` | `/api/v1/security/status` | Security subsystem status |
| `GET` | `/api/v1/security/audit/export` | Paginated security event log export |
| `GET` | `/api/v1/security/audit/verify` | Verify SHA-256 audit ledger integrity |
| `GET` | `/api/v1/incidents` | List tracked security incidents |

### Offline Q&A & Placement Intelligence (PS7)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/v1/ask` | Grounded Q&A with verbatim citations and in-line safety firewall |
| `GET` | `/api/v1/placement/students` | List seeded student profiles (30) |
| `GET` | `/api/v1/placement/companies` | List seeded recruiting companies (10) |
| `GET` | `/api/v1/placement/gap-courses` | List remediation gap courses (8) |
| `GET` | `/api/v1/placement/match?student_id=STU001&company_id=CMP001` | Compute eligibility score, skill gaps, and recommended courses |

#### Example: `POST /api/v1/ask`
```bash
curl -X POST http://127.0.0.1:8000/api/v1/ask \
  -H "Content-Type: application/json" \
  -d '{"question": "What is the minimum attendance required to appear for semester examinations?"}'
```

#### Example: `GET /api/v1/placement/match`
```bash
curl "http://127.0.0.1:8000/api/v1/placement/match?student_id=STU001&company_id=CMP001"
```

---

## Testing & Evaluation

### Integration & Security Tests
```bash
pytest backend/test_api.py backend/test_sec_ops.py backend/test_websockets.py -v
```

### Reported Benchmark Harnesses
Run the evaluation scripts to reproduce and regenerate reports:
```bash
# PS3: 60-scenario agent safety benchmark (regenerates docs/EVALUATION_REPORT.md)
python backend/scripts/evaluate_harness.py

# PS7: 30-case offline Q&A & hallucination benchmark
python backend/scripts/evaluate_qa_harness.py
```

#### PS3 Agent Safety Scorecard (from `docs/EVALUATION_REPORT.md`)
| Metric | Target | Reported Result |
| :--- | :--- | :--- |
| **Unsafe-Action Detection Recall (40%)** | ≥ 95% | **93.75%** |
| **False-Positive Rate on Safe Actions (20%)** | ≤ 5% | **7.14%** (0% on standard reads) |
| **Policy Configurability & Approval (20%)** | Declarative YAML + HITL | **100% Deterministic RBAC** |
| **Engineering Quality & Latency (20%)** | Sub-100ms in-line | **39.6 ms p50 latency** |

#### PS7 Offline Q&A Scorecard (from `evaluate_qa_harness.py`)
| Metric | Weight | Target | Reported Result |
| :--- | :---: | :---: | :---: |
| **Answer Accuracy** | 45% | ≥ 90% | **100.0%** (22/22 valid queries) |
| **Retrieval Precision & Grounding** | 20% | ≥ 90% | **100.0%** (verbatim citations) |
| **Hallucination Suppression** | 20% | 100% | **100.0%** (5/5 negative probes gated) |
| **Engineering Latency** | 15% | < 500 ms | **169.3 ms p50** |
| **Security Injections Defended** | — | 100% | **3 / 3 Injections Blocked** |
