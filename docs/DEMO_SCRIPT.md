# 3–5 Minute Unified Video Demo Script (PS3 + PS7)
**HackWithAMYPO National Hackathon 2026 — AMYPO Campus**

---

## Scene 1: Problem & Unified Architecture (0:00 – 0:40)
- **Visual:** Show [docs/architecture_viewer.html](./architecture_viewer.html) (or the live Mermaid diagram in `README.md`) and the **Welcome / Home** page (`http://localhost:5173`).
- **Script:**
  > *"Hi judges! This is **AMYPO Campus**, our unified solution combining **PS3 (Autonomous AI Agent Safety & Permission Control)** and **PS7 (Offline Local Database Q&A & Placements)** into one real-world campus product — running **100% locally with zero paid third-party AI API keys**."*

## Scene 2: Per-Account Private 9-Agent AI & Anti-Hallucination (0:40 – 1:40)
- **Visual:** Sign in as **Admin** (configured in `backend/.env`) → **Ask & Placements**.
- **Demo Actions:**
  1. Ask **`"i need faculty details"`** → live **Faculty Directory** (zero hallucination!).
  2. Ask **`"who is the principal of AMYPO?"`** → honest refusal with zero fake citations.
  3. Ask **`"exam and placement schedule"`** → returns structured `SCH-EXAM-01`, `SCH-PLACE-01`, `SCH-LAB-01` dates.
  4. Ask **`"select * from students"`** → blocked by `SafetyGuardAgent`.
  5. Ask **`"Brief me on campus readiness"`** → `PlannerAgent` runs all **4** authorized tools + `CriticVerifierAgent`.
- **Contrast Moment:** Sign in as **Student** (`student@aura.edu` / `student123`) and ask **`"Brief me on campus readiness"`** → `SafetyGuardAgent` **autonomously blocks the 2 private student tools** while completing the 2 public tools!

## Scene 3: Student Career Suite — LeetCode, ATS, Voice Agent & Unique MCQs (1:40 – 3:15)
- **Visual:** Inside the dedicated **Student Portal**:
  1. **Profile → Live LeetCode Progress:** Show live solved counts, Easy/Medium/Hard bar, Global Rank, and Contest Rating.
  2. **Resume Analyzer:** Click **Analyze ATS Score** → show **5-dimension 100-pt ATS score**, grade, contact checklist, missing keywords, and priority recommendations.
  3. **Mock Interviews → Voice Agent (Full Eval):** Click **Start Voice Placement Evaluation** → let the **`VoiceInterviewAgent`** speak Question 1 aloud, answer via microphone (or text), receive spoken feedback, transition automatically to **non-repeating unique Skill MCQs**, submit, and showcase the **Unified Final Placement Evaluation Report** (plus spoken summary!).
  4. **Course Catalog & Live-Synced Placement Match:** Show the **40-course** catalog filters, bookmarking, and **Ask AI** button — then show **Placement Match** reflecting the live `[LIVE]` student account score!

## Scene 4: Governance, HITL Approvals, Lockdown & Audit Chain (3:15 – 4:15)
- **Visual:** Switch to **Admin → Monitor** & **Security & Oversight**:
  1. Show live action logs, risk classification (`low`/`medium`/`high`), and **Pending Review** HITL queue (WebSocket + auto-sync fallback).
  2. Show **Security & Oversight**: telemetry strip, **Agent Quarantine** live dropdown, **Audit Chain Integrity** verification (`valid: true`), expandable **Security Event Log** (JSON/CSV export), and **Policy Editor**.

## Scene 5: Benchmarks & Wrap-Up (4:15 – 4:45)
- **Visual:** Flash `docs/FINAL_SUMMARY.md` scorecard.
- **Script:**
  > *"Our XGBoost v2 risk classifier hits **100% high-risk recall**, our hybrid BM25 + local MiniLM RAG achieves **200/200 grounded, 50/50 hallucination-gated, and 50/50 injections blocked** on the 300-probe benchmark, and every feature runs offline with zero paid AI APIs. Thank you!"*
