"""Generate a crisp, publication-grade Unified PS3 + PS7 Architecture Diagram
for AMYPO Campus (HackWithAMYPO National Hackathon 2026).

Saves directly to docs/architecture_diagram.png.
"""

import os
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch


def _box(ax, x, y, w, h, title, subtitle="", fc="#FFFFFF", ec="#122620", tc="#122620", sc="#5E706A", lw=1.4):
    patch = FancyBboxPatch(
        (x, y), w, h,
        boxstyle="round,pad=0.04,rounding_size=0.14",
        facecolor=fc, edgecolor=ec, linewidth=lw, zorder=3,
    )
    ax.add_patch(patch)
    if subtitle:
        ax.text(x + w / 2, y + h * 0.62, title, ha="center", va="center",
                fontsize=9.2, fontweight="bold", color=tc, zorder=4)
        ax.text(x + w / 2, y + h * 0.30, subtitle, ha="center", va="center",
                fontsize=7.0, color=sc, zorder=4)
    else:
        ax.text(x + w / 2, y + h / 2, title, ha="center", va="center",
                fontsize=9.2, fontweight="bold", color=tc, zorder=4)


def _arrow(ax, x1, y1, x2, y2, color="#0F6B5B", label="", lx=None, ly=None):
    arr = FancyArrowPatch(
        (x1, y1), (x2, y2),
        arrowstyle="-|>,head_length=0.55,head_width=0.32",
        color=color, linewidth=1.6, zorder=2, mutation_scale=12,
    )
    ax.add_patch(arr)
    if label:
        ax.text(lx if lx is not None else (x1 + x2) / 2,
                ly if ly is not None else (y1 + y2) / 2 + 0.16,
                label, ha="center", va="center", fontsize=6.6,
                color=color, fontweight="bold",
                bbox=dict(boxstyle="round,pad=0.14", fc="#F4F1EA", ec="none"), zorder=5)


def draw_architecture():
    fig, ax = plt.subplots(figsize=(15, 8.8), dpi=220)
    fig.patch.set_facecolor("#F4F1EA")
    ax.set_facecolor("#F4F1EA")
    ax.set_xlim(0, 15)
    ax.set_ylim(0, 8.8)
    ax.axis("off")

    # Header
    ax.text(7.5, 8.28, "AMYPO Campus — Unified AI Governance & Campus Intelligence Architecture",
            ha="center", va="center", fontsize=14.5, fontweight="bold", color="#122620")
    ax.text(7.5, 7.90, "HackWithAMYPO National Hackathon 2026  ·  Unified PS3 (Agent Safety & RBAC) + PS7 (Offline Database Q&A & Placements)",
            ha="center", va="center", fontsize=8.8, color="#0F6B5B", fontweight="bold")

    # Layer 1 — Role-Based Portals
    ax.text(0.55, 7.36, "CLIENT LAYER (REACT 19 + VITE + TAILWIND)", fontsize=7.5, fontweight="bold", color="#5E706A")
    _box(ax, 0.5, 6.25, 3.1, 0.88, "Student Portal", "Voice Agent · ATS · Unique MCQs · LeetCode", fc="#FFFFFF", ec="#0F6B5B")
    _box(ax, 4.05, 6.25, 3.1, 0.88, "Faculty Portal", "Attendance · Analytics · Mentorship · 360 View", fc="#FFFFFF", ec="#0F6B5B")
    _box(ax, 7.6, 6.25, 3.2, 0.88, "Admin & Security Console", "Monitor · Agents · Models · Lockdown · Policy", fc="#FFFFFF", ec="#122620")
    _box(ax, 11.25, 6.25, 3.25, 0.88, "Ask & Placements Hub", "9-Agent Chat · Live Match · 40-Course Catalog", fc="#E3F2EE", ec="#0F6B5B")

    # Layer 2 — API & Auth Gateway
    _box(ax, 0.5, 4.92, 14.0, 0.82, "FastAPI Gateway  ·  JWT + HttpOnly Refresh Cookies  ·  5-Role Campus RBAC  ·  TTL Cache  ·  WebSocket Stream",
         "111+ OpenAPI Endpoints  ·  POST /api/v1/evaluate-action  ·  POST /api/v1/ask  ·  POST /api/v1/qa/chat  ·  GET /api/v1/health",
         fc="#122620", ec="#122620", tc="#F4F1EA", sc="#B7DEC9")

    for cx in (2.05, 5.6, 9.2, 12.87):
        _arrow(ax, cx, 6.23, cx, 5.76, color="#122620")

    # Layer 3A (Left) — PS3 Agent Safety & Permission Control
    ps3_bg = FancyBboxPatch((0.5, 1.98), 6.55, 2.55, boxstyle="round,pad=0.05,rounding_size=0.18",
                            fc="#FAF8F4", ec="#B4690E", lw=1.3, ls="--", zorder=1)
    ax.add_patch(ps3_bg)
    ax.text(0.8, 4.30, "PS3  ·  IN-LINE AGENT SAFETY & GOVERNANCE ENGINE", fontsize=7.6, fontweight="bold", color="#B4690E")

    _box(ax, 0.78, 3.25, 1.9, 0.82, "Deterministic\nGuardrails", "SQL/Shell/Prompt <0.5ms", fc="#FFFFFF", ec="#B4690E")
    _box(ax, 2.9, 3.25, 1.95, 0.82, "Local ML Risk\nEngine", "MiniLM + XGBoost + SHAP", fc="#FFFFFF", ec="#122620")
    _box(ax, 5.08, 3.25, 1.72, 0.82, "RBAC Policy\nEngine", "rules.yaml + DB rules", fc="#FFFFFF", ec="#0F6B5B")
    _arrow(ax, 2.7, 3.66, 2.88, 3.66, color="#B4690E")
    _arrow(ax, 4.87, 3.66, 5.06, 3.66, color="#0F6B5B")

    _box(ax, 0.78, 2.18, 1.8, 0.68, "ALLOW", "Safe Action", fc="#E3F4ED", ec="#1C8A43", tc="#0B5D40")
    _box(ax, 2.86, 2.18, 1.98, 0.68, "HUMAN REVIEW", "HITL Queue + WS", fc="#FDF2DF", ec="#B4690E", tc="#8A4F07")
    _box(ax, 5.10, 2.18, 1.70, 0.68, "BLOCK", "Fail-Closed", fc="#FBEAEA", ec="#B43434", tc="#962626")
    _arrow(ax, 5.6, 3.23, 1.7, 2.89, color="#1C8A43")
    _arrow(ax, 5.9, 3.23, 3.85, 2.89, color="#B4690E")
    _arrow(ax, 6.2, 3.23, 5.95, 2.89, color="#B43434")

    # Layer 3B (Right) — PS7 + 9-Agent Intelligence Pipeline
    ps7_bg = FancyBboxPatch((7.45, 1.98), 7.05, 2.55, boxstyle="round,pad=0.05,rounding_size=0.18",
                            fc="#FAF8F4", ec="#0F6B5B", lw=1.3, ls="--", zorder=1)
    ax.add_patch(ps7_bg)
    ax.text(7.75, 4.30, "PS7  ·  9-AGENT OFFLINE RAG, ANALYTICS & EVALUATION", fontsize=7.6, fontweight="bold", color="#0F6B5B")

    _box(ax, 7.72, 3.25, 2.02, 0.82, "Planner & Router\nAgents", "Goal Decomposition + RBAC", fc="#FFFFFF", ec="#0F6B5B")
    _box(ax, 9.96, 3.25, 2.08, 0.82, "Hybrid RAG +\nDense Rerank", "BM25 + MiniLM (0 APIs)", fc="#FFFFFF", ec="#0F6B5B")
    _box(ax, 12.26, 3.25, 1.98, 0.82, "Critic & Citation\nVerifier Gate", "200/200 · 0 Hallucinations", fc="#E3F4ED", ec="#1C8A43", tc="#0B5D40")
    _arrow(ax, 9.76, 3.66, 9.94, 3.66, color="#0F6B5B")
    _arrow(ax, 12.06, 3.66, 12.24, 3.66, color="#1C8A43")

    _box(ax, 7.72, 2.18, 2.02, 0.68, "Analytics & Sync", "Live Students · Schedules", fc="#FFFFFF", ec="#122620")
    _box(ax, 9.96, 2.18, 2.08, 0.68, "VoiceInterviewAgent", "Web Speech TTS/STT + MCQ", fc="#FFFFFF", ec="#1C8A43")
    _box(ax, 12.26, 2.18, 1.98, 0.68, "ATS & Local LLM", "100-pt ATS · Qwen2.5-0.5B", fc="#FFFFFF", ec="#B4690E")

    _arrow(ax, 3.77, 4.90, 3.77, 4.55, color="#B4690E")
    _arrow(ax, 10.97, 4.90, 10.97, 4.55, color="#0F6B5B")

    # Layer 4 — Data & Audit Persistence
    _box(ax, 0.5, 0.65, 4.6, 0.90, "Tamper-Evident Audit Ledger",
         "Sequential SHA-256 Hash Chain  ·  Verify & JSON/CSV Export",
         fc="#122620", ec="#122620", tc="#F4F1EA", sc="#B7DEC9")
    _box(ax, 5.45, 0.65, 5.2, 0.90, "Dual-Mode Database (Supabase + SQLite Failover)",
         "PostgreSQL 17.12  ·  Alembic  ·  Auto 2s Failover  ·  Real-Time Live Sync",
         fc="#FFFFFF", ec="#0F6B5B")
    _box(ax, 11.0, 0.65, 3.5, 0.90, "Public Live / Offline Signals",
         "LeetCode GraphQL (no key)  ·  Local Cache",
         fc="#FFFFFF", ec="#B4690E")

    _arrow(ax, 2.8, 1.98, 2.8, 1.57, color="#122620")
    _arrow(ax, 8.05, 1.98, 8.05, 1.57, color="#0F6B5B")
    _arrow(ax, 12.75, 1.98, 12.75, 1.57, color="#B4690E")

    # Footer note
    ax.text(7.5, 0.25, "Zero Paid Third-Party AI API Keys  ·  100% Local Inference (XGBoost, all-MiniLM-L6-v2, Qwen2.5-0.5B-Instruct)  ·  Offline-Capable",
            ha="center", va="center", fontsize=7.6, color="#5E706A", style="italic")

    docs_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "docs"))
    os.makedirs(docs_dir, exist_ok=True)
    output_docs = os.path.join(docs_dir, "architecture_diagram.png")
    plt.tight_layout(pad=0.6)
    plt.savefig(output_docs, bbox_inches="tight", dpi=220, facecolor=fig.get_facecolor())
    plt.close()
    print(f"Unified architecture diagram generated: {output_docs}")


if __name__ == "__main__":
    draw_architecture()
