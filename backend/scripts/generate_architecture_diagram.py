"""Generate the official Unified PS3 + PS7 Architecture Diagram for AMYPO Campus
matching BOTH HackWithAMYPO National Hackathon 2026 Problem Statement requirements:
  - PS3 p.5: Agent Action Request -> Risk Classification -> Permission Policy Check
             -> (Allow | Human Approval | Block) -> Audit & Monitoring Log
  - PS7 p.5: Document / Data Ingestion -> Local Embedding & Index -> Retrieval Engine
             -> Local Answering Model -> Grounding / Citation -> Query Interface

Output: docs/architecture_diagram.png
"""

import os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch


def _box(ax, x, y, w, h, title, subtitle="", fc="#FFFFFF", ec="#122620",
         tc="#122620", sc="#5E706A", lw=1.4, title_size=8.6, sub_size=6.6):
    patch = FancyBboxPatch(
        (x, y), w, h,
        boxstyle="round,pad=0.03,rounding_size=0.12",
        facecolor=fc, edgecolor=ec, linewidth=lw, zorder=3,
    )
    ax.add_patch(patch)
    if subtitle:
        ax.text(x + w / 2, y + h * 0.63, title, ha="center", va="center",
                fontsize=title_size, fontweight="bold", color=tc, zorder=4)
        ax.text(x + w / 2, y + h * 0.28, subtitle, ha="center", va="center",
                fontsize=sub_size, color=sc, zorder=4)
    else:
        ax.text(x + w / 2, y + h / 2, title, ha="center", va="center",
                fontsize=title_size, fontweight="bold", color=tc, zorder=4)


def _arrow(ax, x1, y1, x2, y2, color="#0F6B5B", label="", lx=None, ly=None):
    arr = FancyArrowPatch(
        (x1, y1), (x2, y2),
        arrowstyle="-|>,head_length=0.52,head_width=0.30",
        color=color, linewidth=1.55, zorder=2, mutation_scale=11,
    )
    ax.add_patch(arr)
    if label:
        ax.text(lx if lx is not None else (x1 + x2) / 2,
                ly if ly is not None else (y1 + y2) / 2 + 0.16,
                label, ha="center", va="center", fontsize=6.4,
                color=color, fontweight="bold",
                bbox=dict(boxstyle="round,pad=0.12", fc="#F4F1EA", ec="none"), zorder=5)


def draw_architecture():
    fig, ax = plt.subplots(figsize=(15.5, 9.6), dpi=220)
    fig.patch.set_facecolor("#F4F1EA")
    ax.set_facecolor("#F4F1EA")
    ax.set_xlim(0, 15.5)
    ax.set_ylim(0, 9.6)
    ax.axis("off")

    # Title Banner
    ax.text(7.75, 9.10, "AMYPO Campus — Unified System Architecture (PS3 + PS7)",
            ha="center", va="center", fontsize=15.0, fontweight="bold", color="#122620")
    ax.text(7.75, 8.70, "HackWithAMYPO National Hackathon 2026  ·  Zero Paid Third-Party AI APIs  ·  100% Local & Offline-Capable",
            ha="center", va="center", fontsize=8.8, color="#0F6B5B", fontweight="bold")

    # ── BAND 1: OFFICIAL PS3 REFERENCE PIPELINE (Agent Safety & Permission Control) ──
    ps3_band = FancyBboxPatch((0.45, 5.45), 14.6, 2.85,
                              boxstyle="round,pad=0.04,rounding_size=0.16",
                              fc="#FAF8F4", ec="#B4690E", lw=1.4, ls="--", zorder=1)
    ax.add_patch(ps3_band)
    ax.text(0.75, 8.02, "TRACK 1 — PS3: AUTONOMOUS AI AGENT SAFETY & PERMISSION CONTROL PIPELINE",
            fontsize=8.1, fontweight="bold", color="#B4690E")
    ax.text(14.78, 8.02, "POST /api/v1/evaluate-action  ·  GET /api/v1/audit-log  ·  GET /api/v1/health",
            fontsize=7.0, fontweight="bold", color="#5E706A", ha="right")

    _box(ax, 0.75, 6.72, 2.85, 0.96, "Agent Action Request",
         "9 Agents & External Tools\nX-Agent-Key / JWT Auth", fc="#FFFFFF", ec="#122620")
    _box(ax, 4.18, 6.72, 3.05, 0.96, "Risk Classification",
         "Deterministic Pre-Filter (<0.5ms)\nMiniLM + XGBoost v2 + SHAP", fc="#FFFFFF", ec="#B4690E")
    _box(ax, 7.80, 6.72, 3.00, 0.96, "Permission Policy Check",
         "Declarative rules.yaml + DB\n5-Role Campus RBAC", fc="#FFFFFF", ec="#0F6B5B")
    _box(ax, 11.40, 6.72, 3.35, 0.96, "Audit & Monitoring Log",
         "SHA-256 Hash-Chained Ledger\nVerify + JSON/CSV Export + Alerts", fc="#122620", ec="#122620", tc="#F4F1EA", sc="#B7DEC9")

    _arrow(ax, 3.62, 7.20, 4.16, 7.20, color="#122620")
    _arrow(ax, 7.25, 7.20, 7.78, 7.20, color="#B4690E")
    _arrow(ax, 10.82, 7.20, 11.38, 7.20, color="#0F6B5B")

    # Branching Outcomes
    _box(ax, 5.20, 5.66, 2.25, 0.68, "ALLOW", "Low-Risk · Authorized", fc="#E3F4ED", ec="#1C8A43", tc="#0B5D40")
    _box(ax, 7.80, 5.66, 2.65, 0.68, "HUMAN APPROVAL", "HITL Queue · WebSocket + Poll", fc="#FDF2DF", ec="#B4690E", tc="#8A4F07")
    _box(ax, 10.80, 5.66, 2.25, 0.68, "BLOCK", "High-Risk · Fail-Closed", fc="#FBEAEA", ec="#B43434", tc="#962626")

    _arrow(ax, 8.65, 6.70, 6.32, 6.36, color="#1C8A43", label="Safe", lx=7.25, ly=6.53)
    _arrow(ax, 9.25, 6.70, 9.15, 6.36, color="#B4690E", label="Sensitive", lx=9.58, ly=6.53)
    _arrow(ax, 9.85, 6.70, 11.92, 6.36, color="#B43434", label="Unsafe / Ban", lx=11.15, ly=6.53)

    # ── BAND 2: OFFICIAL PS7 REFERENCE PIPELINE (Local Database Q&A & Placements) ──
    ps7_band = FancyBboxPatch((0.45, 2.88), 14.6, 2.22,
                              boxstyle="round,pad=0.04,rounding_size=0.16",
                              fc="#FAF8F4", ec="#0F6B5B", lw=1.4, ls="--", zorder=1)
    ax.add_patch(ps7_band)
    ax.text(0.75, 4.80, "TRACK 2 — PS7: LOCAL DATABASE Q&A, 9-AGENT RAG & PLACEMENT PIPELINE",
            fontsize=8.1, fontweight="bold", color="#0F6B5B")
    ax.text(14.78, 4.80, "POST /api/v1/ask  ·  POST /api/v1/qa/chat  ·  GET /api/v1/qa/history  ·  /placement/*",
            fontsize=7.0, fontweight="bold", color="#5E706A", ha="right")

    ps7_nodes = [
        ("Document / Data\nIngestion", "Policies · 40 Courses\nSchedules · Query Logs"),
        ("Local Embedding\n& Index", "all-MiniLM-L6-v2\nBM25Okapi + Stemming"),
        ("Retrieval\nEngine", "Hybrid Rerank\nABAC-RAG Role Filter"),
        ("Local Answering\nModel", "Qwen2.5-0.5B-Instruct\n+ Live Tool Planner"),
        ("Grounding /\nCitation Gate", "Strict Verbatim Check\n200/200 · 0 Halluc."),
        ("Query\nInterface", "Private Account Chat\nVoice · ATS · MCQs"),
    ]
    start_x, box_w, gap_x = 0.72, 2.10, 0.30
    for i, (t, s) in enumerate(ps7_nodes):
        bx = start_x + i * (box_w + gap_x)
        fc = "#E3F4ED" if i == 4 else ("#E3F2EE" if i == 5 else "#FFFFFF")
        ec = "#1C8A43" if i == 4 else "#0F6B5B"
        _box(ax, bx, 3.30, box_w, 1.15, t, s, fc=fc, ec=ec, title_size=8.2, sub_size=6.3)
        if i < len(ps7_nodes) - 1:
            _arrow(ax, bx + box_w + 0.02, 3.87, bx + box_w + gap_x - 0.02, 3.87, color="#0F6B5B")

    # Vertical safety bridge connecting PS3 firewall to PS7 Query Interface
    _arrow(ax, 12.90, 5.43, 12.90, 5.12, color="#B4690E", label="In-Line Safety Gate", lx=13.78, ly=5.27)

    # ── BAND 3: UNIFIED CLIENT PORTALS & DUAL-MODE DATA LAYER ──
    _box(ax, 0.45, 1.56, 3.45, 0.96, "Student Portal",
         "Live LeetCode · 100-pt ATS Analyzer\nVoiceInterviewAgent → Unique MCQs", fc="#FFFFFF", ec="#0F6B5B")
    _box(ax, 4.18, 1.56, 3.35, 0.96, "Faculty Portal",
         "Attendance (Live Sync) · Analytics\nStudent 360° · Mentorship · Assistant", fc="#FFFFFF", ec="#0F6B5B")
    _box(ax, 7.80, 1.56, 3.45, 0.96, "Placement Match & Sync",
         "40% GPA + 60% Skill Match\nAuto-Sync LIVE-* Accounts + TTL Cache", fc="#FFFFFF", ec="#122620")
    _box(ax, 11.53, 1.56, 3.52, 0.96, "Admin & Security Console",
         "Lockdown · Quarantine · Incidents\nPolicy Editor · 5-Role Team Access", fc="#FFFFFF", ec="#B43434")

    for cx in (2.17, 5.85, 9.52, 13.29):
        _arrow(ax, cx, 2.54, cx, 2.86, color="#122620")

    _box(ax, 0.45, 0.48, 9.70, 0.78,
         "Dual-Mode Database: Supabase PostgreSQL 17.12  ↔  Local SQLite Failover (2s Probe)  ·  Alembic Migrations",
         "operators · agents · action_logs · security_events · student_* · faculty_* · qa_students · qa_companies · qa_course_catalog · student_mcq_history",
         fc="#122620", ec="#122620", tc="#F4F1EA", sc="#B7DEC9", title_size=8.4, sub_size=6.3)
    _box(ax, 10.45, 0.48, 4.60, 0.78,
         "Public / Optional Integrations",
         "LeetCode GraphQL (no key, 10m cache)  ·  Resend Alerts (optional)",
         fc="#FFFFFF", ec="#B4690E", title_size=8.2, sub_size=6.2)

    # Bottom caption
    ax.text(7.75, 0.16, "AMYPO Campus  ·  Core AI/ML/RAG/Voice/ATS/MCQ Pipeline Runs 100% Offline Within 8 GB RAM Budget",
            ha="center", va="center", fontsize=7.2, color="#5E706A", style="italic")

    docs_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "docs"))
    os.makedirs(docs_dir, exist_ok=True)
    output_docs = os.path.join(docs_dir, "architecture_diagram.png")
    plt.tight_layout(pad=0.45)
    plt.savefig(output_docs, bbox_inches="tight", dpi=220, facecolor=fig.get_facecolor())
    plt.close()
    print(f"Generated official PS3+PS7 architecture diagram: {output_docs}")


if __name__ == "__main__":
    draw_architecture()
