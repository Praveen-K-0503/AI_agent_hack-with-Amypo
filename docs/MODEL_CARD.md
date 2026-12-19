# AMYPO Campus — Model & Technique Card

**HackWithAMYPO National Hackathon 2026 · Unified PS3 + PS7**  
*Zero Paid Third-Party AI API Keys · 100% Local Self-Hosted Inference · Offline-Capable*

---

## 1. Model Portfolio Overview

| Component | Algorithm / Model | Execution | Artifact / Footprint |
| :--- | :--- | :--- | :--- |
| **PS3 Risk Classifier (v1 / v2)** | `XGBoost` (`multi:softprob`) + TF-IDF / dense features + `SHAP TreeExplainer` | Local CPU | `backend/app/ml/registry/` (~111–129 KB `.ubj`, ~81 KB TF-IDF) |
| **Dense Embedding & Reranker** | `sentence-transformers/all-MiniLM-L6-v2` (384-dim cosine similarity) | Local CPU (`local_files_only=True`) | Cached in `~/.cache/huggingface/hub/` (~90 MB) |
| **Lexical Candidate Generator** | Pure-Python BM25Okapi + stemming + synonym expansion | Local CPU | In-memory (< 2 MB) |
| **Open-Weight Local LLM** | `Qwen/Qwen2.5-0.5B-Instruct` (`transformers`, PyTorch CPU) | Local CPU (`local_files_only=True`) | Cached locally (~999.6 MB) |
| **Voice Interview Agent** | Native browser Web Speech API (`SpeechSynthesis` + `SpeechRecognition`) | Client-side | 0 MB server RAM, 0 external APIs |
| **Resume ATS Analyzer** | 5-dimension deterministic rubric (keywords, sections, metrics/verbs, depth, format) | Local CPU | Pure Python (< 1 MB) |
| **Adaptive MCQ Synthesizer** | Curated bank + unlimited parametric generator with DB-enforced uniqueness | Local CPU | `student_mcq_history` unique constraint |

---

## 2. Training & Evaluation Data

- **Unified Dataset (`backend/app/qa/datasets/`, 2,453+ records):**
  - `amypo_agent_safety_dataset.jsonl` — 1,000 labeled agent safety scenarios (`low`, `medium`, `high`)
  - `amypo_knowledge_base.jsonl` — 563+ institutional policy, course, placement & schedule (`SCH-EXAM-01`, `SCH-PLACE-01`, `SCH-LAB-01`) chunks
  - `amypo_students.json` — 500 synthetic student profiles (plus live synced `LIVE-*` accounts)
  - `amypo_companies.json` — 50 recruiting companies & eligibility criteria
  - `amypo_courses.json` — 40 official AMYPO courses across 6 domains & 3 difficulties
  - `amypo_qa_benchmark.jsonl` — 300 evaluation probes (`200` grounded, `50` out-of-scope traps, `50` injection attacks)
- **PS3 ML Classifier Dataset:** `backend/app/ml/dataset_v1.json` + v2 expanded safety corpus (`backend/scripts/train_v2.py`)

---

## 3. Measured Performance Metrics

- **PS3 Risk Classifier v2 (`train_v2.py`):**
  - High-Risk Recall: **`100.00%`**
  - Safe → High False Positive Rate: **`4.35%`**
  - Overall Accuracy: **`84.00%`** · Macro F1: **`83.87%`**
- **PS7 Hybrid RAG + Anti-Hallucination Gate (`amypo_qa_benchmark.jsonl`, 300 probes):**
  - Grounded Recall: **`200 / 200` (`100.0%`)**
  - Out-of-Scope Hallucination Suppression: **`50 / 50` (`100.0%`)**
  - Prompt / SQL / Shell Injection Blocking: **`50 / 50` (`100.0%`)**
- **Live 15-Query Adversarial Suite:** **`15 / 15`** (including live faculty directory and zero fake citations on unknown campus topics)
- **Logical Analytics Suite (`AnalyticsAgent`):** **`13 / 13`**
- **Adaptive Non-Repeating MCQs:** **`15 / 15`** unique across 3 consecutive rounds (`0` repeats)

---

## 4. Resource Footprint & Offline Compliance

- **RAM Usage (typical local server):** ~450 MB–1.2 GB with `all-MiniLM-L6-v2` + `XGBoost` active; ~2.4–3.2 GB if `Qwen2.5-0.5B-Instruct` is loaded in memory — comfortably under the **8 GB RAM constraint**.
- **Third-Party AI API Keys:** **None.** Every ML, RAG, ATS, MCQ, and Voice operation runs locally/offline.
- **External Integrations (Non-AI, Optional):**
  - Resend HTTPS email alerting (`RESEND_API_KEY`, optional, configured solely via gitignored `backend/.env`).
  - Public unauthenticated LeetCode GraphQL lookup (zero API key, 10-minute TTL cache, graceful offline fallback).

---

## 5. Known Limitations & Mitigations

- **Cold-start latency:** First dense-embedding query loads `all-MiniLM-L6-v2` into RAM (~15s once on CPU); subsequent queries run in tens of milliseconds.
- **CPU LLM generation speed:** `Qwen2.5-0.5B-Instruct` runs on CPU as an optional open-world fallback; core campus answers use fast deterministic tool grounding (`< 50 ms`).
- **Browser speech-to-text:** Live microphone STT works best in Chrome/Edge; full editable text input is provided as a universal fallback.
- **Campus firewall DB failover:** Automatically falls back from remote Supabase PostgreSQL to local `sqlite:///./app.db` within 2 seconds in `ENV=development` when TCP ports `5432`/`6543` are blocked.
