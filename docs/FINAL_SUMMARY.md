# AMYPO Campus — One-Page Final Summary

**HackWithAMYPO National Hackathon 2026 · Unified PS3 + PS7 Submission**

## 1. Problem & Unified Real-World Solution
Organizations deploying AI assistants on campus data face two intertwined risks: **autonomous agent safety failures (PS3)** and **hallucinated or privacy-leaking database Q&A (PS7)**. **AMYPO Campus** solves both in a single offline-capable, zero-paid-API platform uniting AI governance with daily student, faculty, and placement workflows.

```
[Student / Faculty / Admin / Security Portals]
                      │
          [FastAPI + JWT + 5-Role RBAC + TTL Cache]
            ┌─────────┴─────────┐
  [PS3 Safety & Governance]   [PS7 9-Agent Campus Intelligence]
  • Deterministic Guardrails  • PlannerAgent → Per-Tool RBAC → CriticVerifier
  • MiniLM + XGBoost + SHAP   • BM25 + MiniLM Dense Rerank (0 Hallucinations)
  • YAML + UI Policy Editor   • AnalyticsAgent + Campus Schedules + Live Sync
  • WebSocket HITL Queue      • VoiceInterviewAgent → Unique MCQs → Final Eval
            └─────────┬─────────┘
  [SHA-256 Hash-Chained Audit Ledger  ·  Supabase PG / SQLite Failover]
```

## 2. Core Technical Highlights
1. **Zero Paid Third-Party AI APIs:** All classification (`XGBoost v2.0.0`), embeddings (`all-MiniLM-L6-v2`), optional generative fallback (`Qwen/Qwen2.5-0.5B-Instruct`, `local_files_only=True`), ATS scoring, MCQ synthesis, and Voice TTS/STT run locally.
2. **Least-Privilege Agentic AI (PS3 + PS7 Unified):** Compound prompts trigger `PlannerAgent` to decompose goals into ordered tool calls — each authorized individually by `SafetyGuardAgent` before execution. When a student asks a staff-only compound prompt (*"Brief me on campus readiness"*), private student tools are blocked while permitted public tools still succeed.
3. **Real-Time Live Sync Across All Areas:** Updates to a real student's CGPA, skills, resume, academics, or faculty-marked attendance immediately sync into `qa_students`, invalidate TTL caches, and refresh **Placement Match**, **AnalyticsAgent**, and the **AI Chatbot**.
4. **End-to-End Student Career Suite:** Live **LeetCode** stats, **5-dimension 100-pt Resume ATS Analyzer**, dedicated **VoiceInterviewAgent** (auto-speaks questions → live mic STT → spoken rubric feedback → **unlimited non-repeating skill MCQs** → unified final report), and a **40-course** interactive catalog.
5. **Enterprise Security & Resilience:** Email+password auth, rotating `HttpOnly` refresh cookies, Forgot/Reset password, global lockdown, agent quarantine, tamper-evident SHA-256 audit chain, and automatic 2-second failover from Supabase PostgreSQL to local SQLite.

## 3. Verified Results
| Dimension | Measured Result |
| :--- | :--- |
| **PS3 Unsafe-Action Recall (XGBoost v2)** | **`100.00%`** (`4.35%` safe→high FP · `84.00%` accuracy) |
| **PS7 300-Probe Strict Benchmark** | **`200 / 200`** grounded · **`50 / 50`** hallucination-gated · **`50 / 50`** injections blocked |
| **Live 15-Query Anti-Hallucination Suite** | **`15 / 15`** (including live faculty directory & unknown-topic refusal) |
| **Logical Analytics Suite (`AnalyticsAgent`)** | **`13 / 13`** (composite rankings, filters, comparisons, schedules) |
| **Live Sync Propagation** | **`5 / 5`** real accounts synced automatically across Match & Chatbot |
| **Adaptive Non-Repeating MCQs** | **`15 / 15`** unique across 3 consecutive rounds (`0` repeats) |
| **API & Frontend Integrity** | **`111+`** endpoints in `openapi.yaml` · `vite build` **0 errors** |

## 4. Complete Submission Deliverables
1. **Git Repository:** Clean commit history (`origin/main`) with `backend/.env` and backups excluded.
2. **Setup & Run Docs:** `README.md` + Windows launchers (`run.bat`, `seed.bat`, `test.bat`).
3. **Containers:** `Dockerfile`, `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`.
4. **OpenAPI Spec:** `openapi.yaml` (exported directly from live `/openapi.json`).
5. **Architecture Diagram:** `docs/architecture_diagram.png` (unified PS3 + PS7 + 9-agent diagram).
6. **Model Card:** `docs/MODEL_CARD.md`.
7. **Evaluation Reports:** `docs/EVALUATION_REPORT.md` (PS3) & `docs/QA_EVALUATION_REPORT.md` (PS7).
8. **Demo Script:** `docs/DEMO_SCRIPT.md` (3–5 minute live end-to-end walkthrough).
