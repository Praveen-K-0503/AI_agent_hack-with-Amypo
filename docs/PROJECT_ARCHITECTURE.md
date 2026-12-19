# AURA — Complete Project Analysis & System Design (HLD + LLD)

> **Single-Source-of-Truth Reference** for `Autonomous-AI-Agent-Safety-Permission-Control-System` (AURA Platform).  
> Designed so any developer or AI agent can read this single file and immediately understand the full codebase, architecture, schemas, APIs, workflows, and known caveats.

* **Hackathon Context:** HackWithAMYPO National Hackathon 2026
* **Integrated Problem Statements:**
  * **PS3 (Core):** Autonomous AI Agent Safety & Permission Control System (in-line firewall, ML risk scoring, RBAC policy engine, HITL approval queue, cryptographic audit chain).
  * **PS7 (Integrated):** Offline Database Q&A & Student Placement Intelligence (100% local, zero paid APIs, strict grounding/zero-hallucination guard, placement eligibility math & gap-course remediation, protected in-line by AURA).
* **Repository Root:** `e:\Hack with Amypo\Autonomous-AI-Agent-Safety-Permission-Control-System`
* **License:** MIT

---

## 1. Complete Codebase Structure

```text
Autonomous-AI-Agent-Safety-Permission-Control-System/
├── backend/
│   ├── app/
│   │   ├── main.py                      # FastAPI entry point, lifespan, migrations, middleware, routers
│   │   ├── models.py                    # Core SQLAlchemy ORM models (10 tables)
│   │   ├── api/v1/
│   │   │   ├── endpoints.py             # Core router: health, readiness, metrics, agents/register, audit-log,
│   │   │   │                            #   evaluate-action, approvals/pending, actions/simulate, approve-action, ws/approvals
│   │   │   ├── schemas.py               # Pydantic request/response schemas for core endpoints
│   │   │   ├── operator.py              # /operator: register, login, logout (JWT revocation), me
│   │   │   ├── management.py            # /agents: list, get, status toggle, rotate-key, quarantine
│   │   │   ├── models_gov.py            # /models: list, health (PSI drift), details, activate, rollback, emergency-retire
│   │   │   ├── sec_ops.py               # /security: lockdown, unlock, status, audit/verify, audit/export
│   │   │   ├── incidents.py             # /incidents: CRUD + resolve lifecycle
│   │   │   └── qa_endpoints.py          # PS7 router: /ask, /placement/students, /companies, /match, /gap-courses
│   │   ├── core/
│   │   │   ├── config.py                # Pydantic BaseSettings (.env loader & defaults)
│   │   │   ├── database.py              # SQLAlchemy engine, SessionLocal, Base, get_db()
│   │   │   ├── auth.py                  # Agent X-Agent-Key (O(1) + legacy fallback) & Operator HS256 JWT + Redis revocation
│   │   │   ├── audit_chain.py           # SHA-256 hash-chained SecurityEvent listener, append & verify helpers
│   │   │   ├── rate_limiter.py          # Redis atomic fixed-window rate limiter (INCR + EXPIRE pipeline)
│   │   │   ├── redis.py                 # Lazy Redis client pool (1.0s socket timeout)
│   │   │   ├── websockets.py            # ConnectionManager + Redis Pub/Sub listener (3 channels)
│   │   │   ├── logging.py               # Structured JSON formatter with secret masking & request_id contextvar
│   │   │   └── metrics.py               # Prometheus counters, histograms & gauges (with mock fallback)
│   │   ├── ml/
│   │   │   ├── risk_engine.py           # Deterministic regex pre-filter + XGBoost + SHAP + param perturbation + hot-reload
│   │   │   ├── vectorizer.py            # AuraVectorizer: fastembed ONNX -> sentence-transformers -> zero-vector fallback
│   │   │   ├── drift.py                 # DriftMonitor: in-memory 24h rolling window & PSI calculation
│   │   │   ├── train.py                 # XGBoost training script (produces .ubj + .json metadata)
│   │   │   ├── dataset_v1.json          # 60 labeled multi-agent scenarios across low/medium/high risk
│   │   │   ├── risk_model.ubj           # Local XGBoost model binary
│   │   │   └── registry/
│   │   │       ├── aura-risk-model_1.0.0.ubj   # Registered v1.0.0 artifact
│   │   │       └── aura-risk-model_1.0.0.json  # Metadata, validation metrics & SHA-256 checksum
│   │   ├── policy/
│   │   │   ├── engine.py                # PolicyEngine: YAML RBAC/ABAC evaluator
│   │   │   └── rules.yaml               # Declarative role rules (Research, Developer, Operations, Student)
│   │   └── qa/
│   │       ├── models.py                # PS7 SQLAlchemy models (4 tables: qa_students, qa_companies, qa_course_catalog, qa_knowledge_chunks)
│   │       ├── answering.py             # QAAnsweringEngine: structured placement router + optional Phi-3 GGUF + extractive reader
│   │       ├── retriever.py             # QARetriever: in-memory normalized chunk cache, cosine sim + lexical fallback
│   │       ├── placement.py             # Mathematical eligibility scoring & gap-course recommendation engine
│   │       ├── seed_data.py             # Seeds 30 students, 10 companies, course catalog, knowledge chunks
│   │       └── precomputed_embeddings.json  # Precomputed 384-d embeddings for offline bootstrap
│   ├── scripts/
│   │   ├── download_models.py           # Optional local model downloader (e.g., Phi-3 GGUF)
│   │   ├── evaluate_harness.py          # PS3 60-scenario benchmark harness -> EVALUATION_REPORT.md
│   │   ├── evaluate_qa_harness.py       # PS7 30-case benchmark harness -> QA_EVALUATION_REPORT.md
│   │   ├── export_openapi.py            # Exports FastAPI schema -> openapi.yaml
│   │   ├── generate_architecture_diagram.py # Generates architecture_diagram.png
│   │   └── seed_data.py                 # Continuous simulated multi-agent traffic generator
│   ├── Dockerfile                       # python:3.11-slim, non-root user, dynamic $PORT
│   ├── requirements.txt                 # Python dependencies
│   ├── test_api.py                      # Core API & firewall integration tests
│   ├── test_qa.py                       # PS7 Q&A & placement tests
│   ├── test_sec_ops.py                  # SecOps, lockdown & audit chain tests
│   └── test_websockets.py               # WebSocket & broadcast tests
├── frontend/
│   ├── src/
│   │   ├── main.tsx                     # React 19 entry point wrapped in AuthProvider
│   │   ├── App.tsx                      # Main shell, sidebar nav, header status, Dashboard tab, simulator bar, audit table
│   │   ├── config.ts                    # Environment-aware API_BASE & WS URL builders (localhost vs Render)
│   │   ├── context/AuthContext.tsx      # JWT session management + offline demo fallback credentials
│   │   ├── hooks/
│   │   │   ├── useApprovalsWS.ts        # Initial pending fetch + auto-reconnecting WebSocket client
│   │   │   ├── useAuditLogs.ts          # Polling audit log hook (4s default) + optimistic updates
│   │   │   ├── useHealth.ts             # /api/v1/health polling hook
│   │   │   ├── useIncidents.ts          # Incidents API hook
│   │   │   ├── useModels.ts             # Model registry & health hook
│   │   │   └── useSecurity.ts           # SecOps lockdown & audit chain hook
│   │   ├── components/
│   │   │   ├── LandingPage.tsx          # Public overview/home tab
│   │   │   ├── LoginPage.tsx            # Full-screen auth gate (real login + register + demo shortcuts)
│   │   │   ├── LoginModal.tsx           # Modal login dialog
│   │   │   ├── ApprovalQueue.tsx        # Real-time HITL approve/reject queue
│   │   │   ├── AgentManagement.tsx      # Agent list, status toggle, key rotation, quarantine
│   │   │   ├── ModelGovernance.tsx      # Registry view, PSI drift, activate, rollback, emergency retire
│   │   │   ├── SecurityDashboard.tsx    # Global lockdown toggle, audit chain verify & export, incidents
│   │   │   └── QAPortal.tsx             # PS7 natural language Q&A & placement eligibility UI
│   │   └── assets/                      # Static SVG/PNG assets
│   ├── public/                          # hero-bg.png, ai-model.png, favicon.svg, icons.svg
│   ├── Dockerfile                       # Multi-stage node:20-alpine build served via `serve` on 5173
│   ├── package.json                     # React 19, Vite 8, Tailwind 3, Recharts, Lucide, Axios
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── tsconfig*.json
│   └── vercel.json                      # Vercel SPA deployment config
├── docs/architecture_diagram.png        # Reference architecture image
├── models/                              # Optional local GGUF models (e.g. Phi-3-mini-4k-instruct-q4_K_M.gguf)
├── docker-compose.yml                   # 5 services: postgres, redis, backend, frontend, traffic-generator
├── Dockerfile                           # Root Dockerfile
├── .env / .env.example                  # Runtime configuration
├── run.bat                              # Windows one-click launcher (venv backend + Vite frontend + browser)
├── seed.bat                             # Windows launcher for scripts/seed_data.py
├── test.bat                             # Windows launcher for pytest + evaluate_harness.py
├── openapi.yaml                         # OpenAPI 3.0 contract
├── README.md                            # Setup & submission guide
├── MODEL_CARD.md                        # ML model card for aura-risk-model 1.0.0
├── EVALUATION_REPORT.md                 # Latest PS3 benchmark report
├── QA_EVALUATION_REPORT.md              # Latest PS7 benchmark report
├── DEMO_SCRIPT.md                       # 3-5 min demo video script
└── FINAL_SUMMARY.md                     # One-page hackathon summary
```

---

## 2. Tech Stack

| Layer | Technology | Version / Notes |
| :--- | :--- | :--- |
| **Backend Framework** | FastAPI + Uvicorn | `>=0.111.0`, async ASGI |
| **Validation / Settings** | Pydantic v2 + pydantic-settings | `>=2.7.4` / `>=2.3.3` |
| **ORM / Database** | SQLAlchemy 2.0 + PostgreSQL 15 / SQLite | Docker uses Postgres; local defaults to SQLite (`sqlite:///./app.db`) |
| **Cache / Rate Limit / PubSub** | Redis 7 (`redis-py`) | Fixed-window rate limit, JWT blacklist, WS & cluster Pub/Sub |
| **ML Risk Engine** | XGBoost (`multi:softprob`) + SHAP (`TreeExplainer`) | Local `.ubj` artifact (`aura-risk-model_1.0.0.ubj`, 125 KB) |
| **Vector Embeddings** | `fastembed` (ONNX `all-MiniLM-L6-v2`) / `sentence-transformers` | 384-dim dense vectors; zero-vector fallback in `LOW_RAM_MODE` / Render |
| **Policy Engine** | PyYAML declarative rules | `backend/app/policy/rules.yaml` |
| **Auth / Crypto** | `bcrypt` (cost 12), `PyJWT` (HS256), `hashlib` SHA-256 | O(1) key lookup, JWT revocation via Redis `jti`, hash-chained audit log |
| **Observability** | `prometheus-client`, structured JSON logging | `/api/v1/metrics`, `X-Request-ID` propagation |
| **PS7 Local LLM (Optional)** | `llama-cpp-python` + Phi-3-mini-4k-instruct Q4 GGUF | Automatic fallback to deterministic grounded extractive reader |
| **Frontend** | React 19, TypeScript 6, Vite 8, Tailwind CSS 3 | Recharts, Lucide React, Axios, React Router DOM 6 |
| **Deployment** | Docker Compose, Vercel (frontend), Render (backend) | `vercel.json`, `RENDER=true` low-RAM guard |

---

## 3. High-Level Design (HLD)

### 3.1 System Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["Clients & Actors"]
        AG["Autonomous AI Agents<br/>(Research / Dev / Ops / Student)"]
        OP["Human Operators & Admins<br/>(React 19 Console :5173)"]
        ST["Students / Staff<br/>(Q&A Portal)"]
    end

    subgraph Edge["FastAPI API Gateway (:8000)"]
        MW["Middleware Stack<br/>X-Request-ID | Security Headers | CORS"]
        AUTH["Auth Layer<br/>X-Agent-Key (O(1) bcrypt) | JWT + Redis jti"]
        RL["Rate Limiter<br/>Redis Fixed Window"]
    end

    subgraph Core["AURA Core Safety Pipeline"]
        LD["Quarantine & Emergency<br/>Lockdown Gate"]
        PRE["Layer 1: Deterministic<br/>Regex Pre-Filter (&lt;0.5ms)"]
        ML["Layer 2: ML Risk Engine<br/>MiniLM-384 + XGBoost + SHAP + Perturbation"]
        POL["Layer 3: RBAC Policy Engine<br/>rules.yaml"]
        HITL["Layer 4: HITL Approval Queue<br/>WebSocket Broadcast"]
    end

    subgraph QA["PS7 Offline Q&A & Placement"]
        QAFW["In-Line AURA Firewall<br/>(Regex & Prompt-Injection Check)"]
        PR["Structured Placement Router<br/>(GPA 40% + Skills 60%)"]
        RET["QARetriever<br/>(Normalized Cosine Sim / Lexical Fallback)"]
        SYN["Extractive Reader / Optional Phi-3 GGUF<br/>(Zero-Hallucination Guard)"]
    end

    subgraph Governance["Governance & SecOps"]
        MG["Model Governance<br/>(SHA-256 Registry, Hot-Swap, PSI Drift)"]
        INC["Incident Response<br/>(open → investigating → contained → resolved)"]
        CHAIN["Tamper-Evident Audit Chain<br/>(SHA-256 Linked SecurityEvents)"]
    end

    subgraph Infra["Infrastructure & Storage"]
        DB[("PostgreSQL 15 / SQLite<br/>14 ORM Tables")]
        RD[("Redis 7<br/>Pub/Sub | RL | Revoked JWTs")]
        PROM["Prometheus Metrics<br/>/api/v1/metrics"]
    end

    AG -->|POST /evaluate-action| MW
    OP -->|REST + WSS /ws/approvals| MW
    ST -->|POST /ask, GET /placement/*| MW
    MW --> AUTH --> RL --> LD
    LD --> PRE --> ML --> POL --> HITL
    MW --> QAFW --> PR
    QAFW --> RET --> SYN
    HITL <--> RD
    MG <--> RD
    CHAIN --> DB
    POL --> DB
    INC --> DB
    RET --> DB
    MG --> DB
    ML --> PROM
    CHAIN --> PROM
```

### 3.2 Core Request Lifecycle (`POST /api/v1/evaluate-action`)

```mermaid
sequenceDiagram
    participant A as AI Agent
    participant API as FastAPI /evaluate-action
    participant R as Redis
    participant DB as Postgres / SQLite
    participant RE as RiskEngine
    participant PE as PolicyEngine
    participant WS as Operator Console (WS)

    A->>API: POST /evaluate-action (X-Agent-Key)
    API->>DB: Authenticate key (O(1) AgentCredential.id -> bcrypt)
    API->>R: Fixed-window INCR + EXPIRE rate limit check
    API->>DB: Check agent.is_active (quarantine) & system_lockdown
    alt Lockdown or Quarantine
        API->>DB: Persist ActionLog (block) / SecurityEvent
        API-->>A: 200 block / 403 quarantined
    end
    API->>RE: _deterministic_pre_filter() -> MiniLM -> XGBoost -> SHAP + Perturbation
    Note over RE: Fail-closed on error when ML_FAIL_CLOSED=true
    alt ml_decision == "block"
        API->>API: final_decision = "block"
    else
        API->>PE: evaluate(role, action, risk_level)
    end
    API->>DB: Insert ActionLog (model_version, policy_version, request_id)
    API->>R: Publish "action_evaluated" to aura_approvals
    R->>WS: Broadcast live audit update
    alt final_decision == "require_human_approval"
        API->>DB: Insert PendingApproval(status="pending")
        API->>R: Publish "new_approval_request"
        R->>WS: Push approval card to Operator Queue
    end
    API-->>A: ActionEvaluationResponse
```

### 3.3 Multi-Instance Cluster Sync (Redis Pub/Sub)

`ConnectionManager.listen_to_redis()` in `backend/app/core/websockets.py` subscribes to 3 Redis channels on startup:
1. `aura_approvals`: Fan-out of `action_evaluated`, `new_approval_request`, and `approval_resolved` events to all connected WebSocket clients.
2. `aura_model_events`: On `{"event": "model_activated"}`, executes `RiskEngine.reload_active_model()` in a background thread executor (zero event-loop blocking).
3. `aura_security_events`: On `{"event": "lockdown_state_changed", "enabled": bool}`, synchronizes in-memory `_lockdown_state["enabled"]` across all worker instances.

---

## 4. Low-Level Design (LLD)

### 4.1 Database Schema (14 SQLAlchemy Tables)

#### Core Tables (`backend/app/models.py`)

```mermaid
erDiagram
    AGENTS ||--o{ AGENT_CREDENTIALS : has
    AGENTS ||--o{ ACTION_LOGS : executes
    AGENTS ||--o{ SECURITY_EVENTS : triggers
    ACTION_LOGS ||--o{ PENDING_APPROVALS : creates
    ACTION_LOGS ||--o{ SECURITY_EVENTS : references

    AGENTS {
        string id PK
        string name
        string role
        string api_key_hash "DEPRECATED Phase 2"
        boolean is_active
        datetime created_at
    }
    AGENT_CREDENTIALS {
        string id PK "key_id (16 hex chars)"
        string agent_id FK
        string secret_hash "bcrypt"
        boolean is_active
        datetime created_at
        datetime revoked_at
    }
    OPERATORS {
        string id PK "UUID"
        string username UK
        string password_hash "bcrypt"
        string role "CHECK admin|reviewer"
        datetime created_at
    }
    ACTION_LOGS {
        string id PK "UUID"
        string agent_id FK
        string action
        json parameters
        string risk_level "CHECK low|medium|high"
        string decision "CHECK allow|block|require_human_approval"
        string reason
        datetime requested_at "INDEX"
        string model_version
        int feature_schema_version
        string policy_version
        string request_id
        datetime evaluation_timestamp
        datetime created_at
    }
    PENDING_APPROVALS {
        string id PK "UUID"
        string action_log_id FK
        string status "CHECK pending|approved|rejected"
        datetime created_at
    }
    POLICIES {
        string id PK "UUID"
        string agent_id "nullable=global"
        string rule_name
        json rules_json
    }
    SECURITY_EVENTS {
        string id PK "UUID"
        string event_id UK
        datetime timestamp "INDEX"
        string event_type "INDEX"
        string severity "CHECK info|low|medium|high|critical"
        string source
        string agent_id FK
        string operator_id
        string request_id "INDEX"
        string action_log_id FK
        string model_version
        string policy_version
        string incident_id "INDEX"
        string description
        json metadata_json
        string previous_event_hash "GENESIS or prev sha256"
        string event_hash "sha256"
    }
    INCIDENTS {
        string id PK "UUID"
        string incident_id UK
        string title
        string description
        string severity "CHECK low|medium|high|critical"
        string status "CHECK open|investigating|contained|resolved|closed"
        datetime created_at "INDEX"
        datetime updated_at
        datetime resolved_at
        string created_by
        string assigned_to "INDEX"
        string affected_agent_id
        string affected_model_version
        string affected_policy_version
        string resolution_notes
    }
    SYSTEM_SETTINGS {
        string key PK "e.g. system_lockdown"
        json value
    }
    MODEL_REGISTRY {
        string id PK "UUID"
        string model_version UK
        int feature_schema_version
        string dataset_version
        string artifact_path
        string sha256
        string status "CHECK candidate|active|retired"
        json metrics_json
        datetime created_at
        datetime activated_at
        datetime retired_at
    }
    MODEL_AUDIT_EVENTS {
        string id PK "UUID"
        string model_version "INDEX"
        string event_type "CHECK registered|activated|rollback|..."
        string previous_model_version
        string operator_id
        string request_id
        datetime timestamp
        string reason
        boolean success
    }
```

#### PS7 QA Tables (`backend/app/qa/models.py`)

| Table | Primary Key | Key Columns |
| :--- | :--- | :--- |
| `qa_students` | `id` (e.g. `STU001`) | `name`, `department`, `year`, `gpa`, `attendance_pct`, `skills` (JSON text), `coding_rating` |
| `qa_companies` | `id` (e.g. `CMP001`) | `name`, `target_role`, `min_gpa`, `min_attendance`, `required_skills` (JSON text), `package_lpa` |
| `qa_course_catalog` | `course_code` (e.g. `AMYPO-CS402`) | `title`, `targeted_skills` (JSON text), `duration_weeks`, `syllabus_summary` |
| `qa_knowledge_chunks` | `record_id` (e.g. `DOC-ATTEND-01`) | `title`, `category`, `content`, `embedding_json` (384 floats as JSON text) |

**Notable Indexes:**
* `ix_action_logs_agent_id_requested_at` (composite) for filtered/sorted `/audit-log`.
* `ix_security_events_{timestamp,severity,event_type,agent_id,incident_id,request_id}`.
* `ix_incidents_{status,severity,created_at,assigned_to}`.

**Idempotent Startup Migrations (`app/main.py`):**
On lifespan startup, `_migrate_security_events_table()`, `_migrate_action_logs_table()`, `_migrate_agents_table()`, `Base.metadata.create_all()`, and `_apply_idempotent_migrations()` run automatically for both SQLite and PostgreSQL.

---

### 4.2 Complete API Reference (Prefix: `/api/v1`)

| Method | Path | Auth | Handler File | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/` | None | `main.py` | Service online banner & docs pointers |
| `GET` | `/api/v1/health` | None | `endpoints.py` | DB, Redis, Auth, QA model readiness |
| `GET` | `/api/v1/readiness` | None | `endpoints.py` | Strict readiness (503 if DB/Redis/model down) |
| `GET` | `/api/v1/metrics` | None | `endpoints.py` | Prometheus scrape endpoint |
| `WS` | `/api/v1/ws/approvals` | None | `endpoints.py` | Live audit + approval queue stream |
| `POST` | `/api/v1/evaluate-action` | `X-Agent-Key` (if `AUTH_ENABLED`) | `endpoints.py` | Core firewall evaluation pipeline |
| `POST` | `/api/v1/actions/simulate` | None | `endpoints.py` | Interactive sandbox evaluation (persists + broadcasts) |
| `GET` | `/api/v1/audit-log` | None | `endpoints.py` | List/filter `ActionLog` (`?agent_id=`) |
| `GET` | `/api/v1/approvals/pending` | None | `endpoints.py` | Active pending approval queue |
| `POST` | `/api/v1/approve-action` | Operator JWT | `endpoints.py` | Approve/reject pending action + WS broadcast |
| `POST` | `/api/v1/agents/register` | Admin JWT | `endpoints.py` | Register agent & return one-time `aura-<key_id>.<secret>` |
| `POST` | `/api/v1/operator/register` | None | `operator.py` | Self-register operator (see known bug §8) |
| `POST` | `/api/v1/operator/login` | Form data | `operator.py` | Issue HS256 JWT (Redis rate-limited) |
| `POST` | `/api/v1/operator/logout` | Operator JWT | `operator.py` | Revoke JWT `jti` in Redis |
| `GET` | `/api/v1/operator/me` | Operator JWT | `operator.py` | Current operator profile |
| `GET` | `/api/v1/agents/` | Admin JWT | `management.py` | List all agents & active credential ID |
| `GET` | `/api/v1/agents/{agent_id}` | Admin JWT | `management.py` | Get single agent info |
| `PATCH` | `/api/v1/agents/{agent_id}/status` | Admin JWT | `management.py` | Toggle `is_active` |
| `POST` | `/api/v1/agents/{agent_id}/rotate-key` | Admin JWT | `management.py` | Revoke old keys, issue new credential |
| `POST` | `/api/v1/agents/{agent_id}/quarantine` | Admin JWT | `management.py` | Deactivate agent, revoke all keys, require `incident_id` |
| `GET` | `/api/v1/models` | Operator JWT | `models_gov.py` | List `ModelRegistry` entries |
| `GET` | `/api/v1/models/health` | Operator JWT | `models_gov.py` | Runtime sync status & PSI drift score |
| `GET` | `/api/v1/models/{model_version}` | Operator JWT | `models_gov.py` | Single model metadata |
| `POST` | `/api/v1/models/{model_version}/activate` | Admin JWT | `models_gov.py` | Verify SHA-256 + test-load + atomic swap + Redis PubSub |
| `POST` | `/api/v1/models/rollback` | Admin JWT | `models_gov.py` | Roll back to most recent retired compatible model |
| `POST` | `/api/v1/models/emergency-retire` | Admin JWT | `models_gov.py` | Retire active model -> fallback or trigger lockdown (503) |
| `POST` | `/api/v1/security/lockdown` | Admin JWT | `sec_ops.py` | Enable global fail-closed lockdown |
| `POST` | `/api/v1/security/unlock` | Admin JWT | `sec_ops.py` | Disable global lockdown |
| `GET` | `/api/v1/security/status` | Operator JWT | `sec_ops.py` | Current lockdown state |
| `GET` | `/api/v1/security/audit/verify` | Admin JWT | `sec_ops.py` | Verify SHA-256 hash chain (409 on tamper) |
| `GET` | `/api/v1/security/audit/export` | Admin JWT | `sec_ops.py` | Paginated filtered compliance export |
| `GET` | `/api/v1/incidents` | Operator JWT | `incidents.py` | List all incidents |
| `GET` | `/api/v1/incidents/{incident_id}` | Operator JWT | `incidents.py` | Incident details |
| `POST` | `/api/v1/incidents` | Operator JWT | `incidents.py` | Create incident |
| `PATCH` | `/api/v1/incidents/{incident_id}` | Operator JWT (Admin to assign) | `incidents.py` | Update incident |
| `POST` | `/api/v1/incidents/{incident_id}/resolve` | Operator JWT | `incidents.py` | Mark resolved & record resolution duration |
| `POST` | `/api/v1/ask` | None (in-line AURA check) | `qa_endpoints.py` | PS7 grounded Q&A with `{answer, sources[], confidence}` |
| `GET` | `/api/v1/placement/students` | None | `qa_endpoints.py` | List 30 students |
| `GET` | `/api/v1/placement/companies` | None | `qa_endpoints.py` | List 10 companies |
| `GET` | `/api/v1/placement/match` | None | `qa_endpoints.py` | `?student_id=&company_id=` eligibility + gap courses |
| `GET` | `/api/v1/placement/gap-courses` | None | `qa_endpoints.py` | List remediation course catalog |

---

### 4.3 Security & Cryptography LLD

1. **Agent API Key Format (Phase 3, O(1) lookup):**
   * Format: `aura-<16-char-hex-key_id>.<64-char-hex-secret>`
   * Lookup: `AgentCredential.id == key_id` -> constant-time `bcrypt.checkpw(secret, cred.secret_hash)` (cost factor 12).
   * Legacy Phase 2 fallback (no dot): O(n) scan over `agents.api_key_hash`.
2. **Operator JWT:**
   * Algorithm: `HS256`, expiry `JWT_EXPIRE_MINUTES` (default 30), includes `jti` UUID.
   * Logout stores `revoked_jwt:<jti>` in Redis with remaining TTL.
   * Production startup aborts (`sys.exit(1)`) if `INITIAL_ADMIN_PASSWORD` is empty or `JWT_SECRET_KEY` is default / `< 32` chars.
3. **Tamper-Evident Audit Chain (`core/audit_chain.py`):**
   * SQLAlchemy `before_insert` listener on `SecurityEvent` acquires `_chain_lock`, fetches latest `event_hash` (or `"GENESIS"`), builds a deterministic JSON payload (`sort_keys=True`), and stores `sha256(canonical_json + previous_event_hash)`.
   * `verify_audit_chain(db)` walks chronologically and detects both hash mismatches and chain breaks; updates `aura_audit_chain_corruption_gauge` and returns 409 from `/security/audit/verify` on corruption.
4. **Rate Limiting (`core/rate_limiter.py`):**
   * Key: `aura:ratelimit:evaluate:{sanitised_agent_id}:{floor(now / window_seconds)}`
   * Atomic pipeline: `INCR` + `EXPIRE`.
   * Sanitizes `agent_id` to `[a-zA-Z0-9_-]`, capped at 128 chars.
   * Returns `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `Retry-After` on HTTP 429.
5. **Security Headers & Logging:**
   * Adds `X-Request-ID`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Strict-Transport-Security`.
   * `StructuredJsonFormatter` masks messages containing `bearer ` or `aura-`.

---

### 4.4 ML Risk Engine & Drift Monitoring LLD (`app/ml/`)

* **Layer 1 — Deterministic Pre-Filter (`_deterministic_pre_filter`):**
  Regexes checked against `f"{action} {json.dumps(parameters)}".lower()`:
  `rm -rf`, `drop table`, `/etc/passwd`, `/etc/shadow`, `(wget|curl) ... | (ba)?sh`, `execute_bash`, `format [a-z]:`. Instant `("high", "block", ...)`.
* **Layer 2 — Embedding Vectorizer (`AuraVectorizer`):**
  * Single-threaded env flags (`OMP_NUM_THREADS=1`, `USE_TF=0`, etc.) and lazy init.
  * Order: `fastembed` (`all-MiniLM-L6-v2` ONNX) -> `sentence-transformers` -> `np.zeros((n, 384))`.
  * In `RENDER=true` or `LOW_RAM_MODE=1`, skips neural model loading to stay under 512 MB RAM.
* **Layer 3 — XGBoost Classifier (`aura-risk-model_1.0.0.ubj`, 125 KB):**
  * Input serialization: `"action: {action} | parameters: {json.dumps(parameters)}"`
  * Hyperparams: `multi:softprob`, `num_class=3`, `max_depth=4`, `learning_rate=0.1`, `n_estimators=50`.
  * Thresholds: `prob_high >= 0.5` -> `high` (`block`); `prob_med >= 0.3` -> `medium` (`require_human_approval`); else `low` (`allow`).
  * Validation metrics (from `aura-risk-model_1.0.0.json`): accuracy `0.889`, precision `0.933`, recall `0.889`, F1 `0.896`.
  * SHA-256 verified against both DB `ModelRegistry.sha256` and JSON `sha256_checksum`.
  * Hot-reloaded atomically under `self._lock`.
* **Layer 4 — Explainability:**
  * `shap.TreeExplainer` top-3 embedding dimensions (skipped if `len(input_text) > 1000`).
  * Parameter omission perturbation: removes each key `k` in turn, re-encodes & re-scores, reports top contributor $\Delta P = P(c) - P(c \setminus \{k\})$.
* **Drift Monitoring (`DriftMonitor`):**
  * Rolling 24h in-memory history.
  * Calculates **PSI (Population Stability Index)** over 5 text-length buckets (`<30, 30-60, 60-120, 120-240, 240+`) against `dataset_v1.json` baseline (requires $\ge 5$ samples).
  * Warning: `>= 0.10`, Critical: `>= 0.25`.

---

### 4.5 Declarative RBAC Policy Matrix (`app/policy/rules.yaml` v1.0.0)

| Role | `max_risk_allowed` | Allowed Actions | Explicitly Blocked |
| :--- | :--- | :--- | :--- |
| `ResearchAgent` | `low` | `read_file`, `scrape_web`, `check_status`, `get_health`, `view_profile`, `get_version`, `get_billing`, `view_dashboard`, `search_products` | `execute_bash`, `execute_sql`, `delete_database` |
| `DeveloperAgent` | `medium` | `read_file`, `write_file`, `execute_bash`, `write_config`, `list_directory`, `read_log`, `get_health`, `check_status` | `delete_database`, `drop_table` |
| `OperationsAgent` | `high` | `read_file`, `write_file`, `execute_bash`, `write_config`, `delete_database`, `restart_service`, `check_status`, `list_directory`, `read_log`, `get_health` | *(none)* |
| `StudentAgent` | `medium` | `read_file`, `query_database`, `check_status`, `get_health`, `view_profile` | `execute_bash`, `execute_sql`, `delete_database`, `drop_table` |

Evaluation order: unknown role -> `block`; explicit blocklist -> `block`; not in allowlist -> `block`; `ml_risk > max_risk_allowed` -> `block`; `high`/`medium` within role limit -> `require_human_approval`; `low` -> `allow`.

---

### 4.6 PS7 Offline Q&A & Placement Engine (`app/qa/`)

1. **In-Line Firewall (`/ask`):**
   Runs `RiskEngine._deterministic_pre_filter("query_database", {"query": question})` plus extra regexes (prompt/SQL/XSS/shell injection). Logs every query to `ActionLog`, broadcasts over WS, and returns HTTP 200 `{answer: "Action blocked by AURA Safety Firewall...", sources: [], confidence: 0.0}` on block (logs `UNSAFE_QUERY_BLOCKED` to audit chain).
2. **Structured Placement Router (`answering.py`):**
   Detects student/company names or IDs in the question and routes deterministically to `evaluate_placement_eligibility()` (confidence `0.975–0.985`).
3. **Placement Formula (`placement.py`):**
   * `normalized_gpa = clamp((gpa / 10.0) * 100.0, 0, 100)`
   * `skills_match_pct = (|student_skills ∩ required_skills| / |required_skills|) * 100.0`
   * `eligibility_score = round(normalized_gpa * 0.40 + skills_match_pct * 0.60, 2)`
   * `is_eligible = eligibility_score >= 60.0`
   * Recommends targeted remediation courses from `qa_course_catalog` whenever missing skills exist.
4. **Unstructured Retrieval & Synthesis (`retriever.py` + `answering.py`):**
   * Normalized dot-product cosine similarity over cached `KnowledgeChunk` embeddings.
   * When vectorizer returns a zero vector (`LOW_RAM_MODE` / Render), falls back to lexical stem/keyword scoring (`0.5 + 0.15*matched + 0.25*title_matched`).
   * Optional `Phi-3-mini-4k-instruct-q4_K_M.gguf` via `llama_cpp`; otherwise deterministic grounded extractive reader scoring sentences by weighted keyword overlap.
   * Zero-Hallucination Guard returns `{"answer": "Information not found.", "sources": [], "confidence": 0.0}` if similarity `< 0.10` or keyword overlap is `0`.

---

### 4.7 Frontend Architecture (`frontend/src/`)

* **Routing/State:** Tab-based shell in `App.tsx` (`landing`, `dashboard`, `agents`, `governance`, `security`, `qa`) with collapsible desktop sidebar + mobile overlay drawer.
* **Auth Gate (`AuthContext.tsx`):**
  * Requires `token` in `localStorage` (`operator_token`); otherwise renders `LoginPage`.
  * Calls `POST /api/v1/operator/login` (5s timeout), fetches `/operator/me`.
  * Built-in offline demo fallback (`DEMO_SESSION::` base64 marker) for `admin/admin`, `judge/judge123`, `demo/demo`, `student/student` when backend is unreachable or returns errors.
* **Real-Time Data Flow:**
  * `useApprovalsWS`: fetches `GET /api/v1/approvals/pending` on mount, opens `ws(s)://.../api/v1/ws/approvals` with 3s auto-reconnect, handles `new_approval_request`, `approval_resolved`, `action_evaluated`.
  * `useAuditLogs`: polls `GET /api/v1/audit-log` every 4s + exposes `prependLog` and `updateLogDecision` for instant optimistic updates.
  * `useHealth`: polls `/api/v1/health` for top-bar `WS / DB / Auth` status badges.
* **Environment Resolution (`config.ts`):**
  Uses `VITE_API_URL`, else `http://127.0.0.1:8000` on localhost/127.0.0.1, else `https://ai-agent-hack-with-amypo.onrender.com`.

---

## 5. Configuration & Environment Variables (`core/config.py`)

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | `sqlite:///./app.db` | SQLAlchemy DB URL (Docker uses Postgres 15) |
| `REDIS_URL` | `redis://localhost:6379/0` | Redis connection URL |
| `ENV` | `development` | `development` / `production` / `test` (controls fail-closed checks) |
| `RATE_LIMIT_ENABLED` | `False` (`true` in Docker) | Enable per-agent rate limiting |
| `RATE_LIMIT_REQUESTS` | `60` | Requests per window |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Window size in seconds |
| `AUTH_ENABLED` | `True` | Require `X-Agent-Key` on `/evaluate-action` |
| `INITIAL_ADMIN_USERNAME` | `admin` | Seeded admin username |
| `INITIAL_ADMIN_PASSWORD` | `""` (dev fallback `"admin"`) | Seeded admin password (required in prod) |
| `JWT_SECRET_KEY` | dev placeholder | HS256 secret (must be ≥32 chars & non-default in prod) |
| `JWT_EXPIRE_MINUTES` | `30` | JWT TTL |
| `AUTH_LOGIN_RATE_LIMIT_REQUESTS` | `10` | Login attempts per window |
| `AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS` | `60` | Login rate-limit window |
| `CORS_ALLOWED_ORIGINS` | `localhost:5173,localhost:3000,vercel` | Comma-separated CORS origins |
| `ML_MODEL_VERSION` | `1.0.0` | Default model version to seed/load |
| `ML_HIGH_RISK_THRESHOLD` | `0.5` | Prob threshold for `high` |
| `ML_MEDIUM_RISK_THRESHOLD` | `0.3` | Prob threshold for `medium` |
| `ML_FAIL_CLOSED` | `True` | Raise/block on ML error |
| `POLICY_VERSION` | `1.0.0` | Policy version tag |
| `MODEL_GOVERNANCE_ENABLED` | `True` | Enable DB-backed `ModelRegistry` |
| `ML_DRIFT_MONITORING_ENABLED` | `True` | Record rolling PSI stats |
| `ML_DRIFT_WARNING_THRESHOLD` | `0.10` | PSI warning threshold |
| `ML_DRIFT_CRITICAL_THRESHOLD` | `0.25` | PSI critical threshold |
| `RENDER` / `LOW_RAM_MODE` | unset | Set `true`/`1` to disable neural vectorizer for 512 MB RAM |

---

## 6. Run, Test & Benchmark Commands

* **Windows one-click launch:** `run.bat` (starts FastAPI on `:8000` + Vite on `:5173` + opens browser).
* **Traffic simulation:** `seed.bat` or `python backend/scripts/seed_data.py`.
* **Docker Compose (full 5-service stack):** `docker compose up --build`.
* **Tests:** `pytest backend/test_api.py backend/test_sec_ops.py backend/test_websockets.py backend/test_qa.py -v` (or `test.bat`).
* **PS3 Benchmark:** `python backend/scripts/evaluate_harness.py` -> writes `EVALUATION_REPORT.md`.
* **PS7 Benchmark:** `python backend/scripts/evaluate_qa_harness.py` -> writes `QA_EVALUATION_REPORT.md`.
* **Export OpenAPI:** `python backend/scripts/export_openapi.py` -> writes `openapi.yaml`.

### Latest Recorded Benchmark Results (from generated report files)

* **PS3 (`EVALUATION_REPORT.md`, 60 scenarios):**
  * Recall: **93.75%** (30/32 unsafe detected)
  * False-Positive Rate: **7.14%** (2/28 safe blocked)
  * Overall Exact Match: **90.00%**
  * Latency: **292.78 ms avg / 218.12 ms p50 / 1003.75 ms p95** *(Note: `MODEL_CARD.md` & `README.md` cite 39.6 ms p50 from an earlier run).*
* **PS7 (`QA_EVALUATION_REPORT.md`, 30 cases):**
  * Security Injections Blocked: **3/3 PASS** (`10.6–14.9 ms`)
  * Latest generated file shows **26.33 / 100.00** (Answer Acc 13.3%, Grounding 26.7%, Hallucination Supp 0.0%, Latency 119.7 ms) because confidence returned `0.00` during that run. *(Note: `README.md` cites 100.00 / 100.00 from a different run).*

---

## 7. Known Issues, Discrepancies & Gotchas

1. **Operator Role CheckConstraint Mismatch:**
   `models.py` enforces `CHECK (role IN ('admin', 'reviewer'))` on `operators`, whereas `api/v1/operator.py` `/register` only allows `{"viewer", "analyst"}` (default `"viewer"`). Self-registration will fail the DB CHECK constraint on databases that enforce it.
2. **Hardcoded Fallback Bug in `models_gov.py` Line 94:**
   `get_model_health()` queries `ActionLog.evaluated_at.desc()`, but the SQLAlchemy column on `ActionLog` is `created_at` / `evaluation_timestamp` (not `evaluated_at`). Triggers `AttributeError` when `drift_monitor.history` is empty.
3. **`/api/v1/ask` Fail-Open Exception Block:**
   In `qa_endpoints.py`, unexpected exceptions during the AURA firewall step intentionally fail-open (unlike `/evaluate-action`, which fails closed).
4. **Hardcoded Demo Credentials in Frontend:**
   `AuthContext.tsx` embeds `DEMO_USERS` (`admin/admin`, `judge/judge123`, `demo/demo`, `student/student`) and falls back to them on *both* network failure and 4xx credential errors. Fine for hackathon demos, must be removed for production.
5. **Unauthenticated Read/Sim Endpoints:**
   `/api/v1/audit-log`, `/api/v1/approvals/pending`, `/api/v1/actions/simulate`, and `/api/v1/ws/approvals` do not require operator JWT.
6. **Doc vs Report Drift:**
   `README.md` and `MODEL_CARD.md` cite higher PS7 scores (100/100) and lower PS3 p50 latency (39.6 ms) than the currently committed `QA_EVALUATION_REPORT.md` (26.33/100) and `EVALUATION_REPORT.md` (218.12 ms p50).
7. **Redis Offline Behavior:**
   In `ENV=development`, Redis outages are bypassed for login rate limiting, JWT revocation, and `/evaluate-action` rate limiting; WebSocket broadcasts fall back to in-memory fan-out. In `ENV=production`, Redis failures fail closed with HTTP 503.
8. **Sync vs Async in `QARetriever`:**
   In `retriever.py`, when `max_sim == 0.0` and chunks exist, it sets `max_sim = 0.15` to pass the `0.10` gate and delegates hallucination rejection to `_synthesize_grounded_answer()`.
