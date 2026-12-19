"""
aura.qa.voice_interview_agent
=============================
Dedicated Autonomous Voice Interview Agent (Agent #9).

Orchestrates a real HackerRank / placement-style 3-phase assessment:
  Phase 1 — Live Spoken Interview (3–5 role & skill-adaptive questions, spoken aloud via TTS + mic STT)
  Phase 2 — Adaptive Non-Repeating Skill MCQ Round (auto-generated from the student's skills & weak areas)
  Phase 3 — Unified Final Performance Evaluation (combines Voice Rubric + MCQ Accuracy into a placement verdict)
"""

from __future__ import annotations

import random
from typing import Any, Dict, List, Optional

VOICE_AGENT_META = {
    "id": "voice_interview_agent_01",
    "name": "VoiceInterviewAgent",
    "role": "VoiceInterviewer",
    "responsibility": (
        "Conducts live spoken placement interviews (auto-reads questions, captures speech, "
        "scores answers aloud), transitions seamlessly to non-repeating skill MCQs, and "
        "produces a unified placement readiness evaluation."
    ),
}


def build_voice_session_questions(
    question_bank: List[Dict[str, Any]],
    student_skills: List[str],
    career_goal: Optional[str],
    count: int = 3,
    category: str = "all",
) -> List[Dict[str, Any]]:
    """Select a balanced, role-aware set of interview questions for a live voice session."""
    count = max(1, min(5, int(count)))
    pool = list(question_bank)
    if category and category.lower() != "all":
        filtered = [q for q in pool if q["category"] == category.lower()]
        if filtered:
            pool = filtered

    goal_low = (career_goal or "").lower()
    skill_low = " ".join(s.lower() for s in student_skills)

    def _priority(q: Dict[str, Any]) -> float:
        cat = q.get("category", "").lower()
        score = random.random() * 0.6
        if cat == "hr":
            score += 0.35
        if cat in skill_low:
            score += 0.5
        if ("ai" in goal_low or "ml" in goal_low or "data" in goal_low) and cat in ("technical", "dsa", "dbms"):
            score += 0.4
        if ("full" in goal_low or "web" in goal_low or "software" in goal_low) and cat in ("dsa", "oops", "dbms", "os", "cn"):
            score += 0.4
        return score

    ranked = sorted(pool, key=_priority, reverse=True)
    # Try to keep distinct categories when picking multiple questions
    chosen: List[Dict[str, Any]] = []
    seen_cats: set[str] = set()
    for q in ranked:
        if len(chosen) >= count:
            break
        if q["category"] not in seen_cats:
            chosen.append(q)
            seen_cats.add(q["category"])
    for q in ranked:
        if len(chosen) >= count:
            break
        if q not in chosen:
            chosen.append(q)

    return [
        {
            "id": q["id"],
            "category": q["category"],
            "difficulty": q["difficulty"],
            "question": q["question"],
            "criteria": q["criteria"],
            "spoken_prompt": f"Question {idx + 1}, {q['category'].upper()}. {q['question']}",
        }
        for idx, q in enumerate(chosen)
    ]


def build_spoken_turn_feedback(rubric_score: float, strengths: List[str], improvements: List[str], is_last: bool) -> str:
    """Short, natural spoken reply read aloud by the Voice Interview Agent after each answer."""
    sc = round(float(rubric_score))
    if sc >= 80:
        lead = f"Excellent answer! You scored {sc} out of 100."
    elif sc >= 60:
        lead = f"Good effort! You scored {sc} out of 100."
    else:
        lead = f"Thanks for answering. You scored {sc} out of 100."

    tip = f" Tip: {improvements[0]}" if improvements else (f" {strengths[0]}" if strengths else "")
    nxt = (
        " Your voice round is complete. Now let's move to your unique Skill MCQ round!"
        if is_last
        else " Let's move to the next question."
    )
    return f"{lead}{tip}{nxt}"


def compute_final_evaluation(
    student_name: str,
    voice_turns: List[Dict[str, Any]],
    mcq_results: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Combine Voice Interview Rubric + Adaptive MCQ Performance into one unified verdict."""
    voice_scores = [float(t.get("rubric_score", 0)) for t in voice_turns]
    voice_avg = round(sum(voice_scores) / len(voice_scores), 1) if voice_scores else 0.0

    concept_avg = round(
        sum(float((t.get("breakdown") or {}).get("concept_coverage", 0)) for t in voice_turns) / max(1, len(voice_turns)),
        1,
    )
    depth_avg = round(
        sum(float((t.get("breakdown") or {}).get("depth_and_clarity", 0)) for t in voice_turns) / max(1, len(voice_turns)),
        1,
    )
    struct_avg = round(
        sum(float((t.get("breakdown") or {}).get("structure_and_examples", 0)) for t in voice_turns) / max(1, len(voice_turns)),
        1,
    )

    mcq_total = len(mcq_results)
    mcq_correct = sum(1 for r in mcq_results if r.get("is_correct"))
    mcq_pct = round((mcq_correct / mcq_total) * 100.0, 1) if mcq_total else 0.0

    # Weighted Placement Evaluation: 55% Voice Interview + 45% Technical Skill MCQs
    if voice_turns and mcq_results:
        overall = round(voice_avg * 0.55 + mcq_pct * 0.45, 1)
    elif voice_turns:
        overall = voice_avg
    else:
        overall = mcq_pct

    if overall >= 85:
        verdict = "Strong Hire Ready"
        grade = "A+"
    elif overall >= 72:
        verdict = "Placement Ready"
        grade = "A"
    elif overall >= 58:
        verdict = "Developing — Almost Ready"
        grade = "B"
    else:
        verdict = "Needs Focused Preparation"
        grade = "C"

    # Per-skill MCQ breakdown
    by_skill: Dict[str, Dict[str, int]] = {}
    for r in mcq_results:
        sk = r.get("skill") or "General"
        st = by_skill.setdefault(sk, {"attempted": 0, "correct": 0})
        st["attempted"] += 1
        if r.get("is_correct"):
            st["correct"] += 1

    skill_breakdown = [
        {
            "skill": sk,
            "correct": v["correct"],
            "attempted": v["attempted"],
            "accuracy_pct": round((v["correct"] / v["attempted"]) * 100.0, 1),
        }
        for sk, v in sorted(by_skill.items())
    ]

    strengths: List[str] = []
    weak_areas: List[str] = []
    action_plan: List[str] = []

    if voice_avg >= 75:
        strengths.append(f"Strong spoken articulation and concept recall ({voice_avg}/100 in voice round).")
    elif voice_turns:
        weak_areas.append(f"Voice answer depth averaged {voice_avg}/100 — practice structured STAR/concept explanations.")
        action_plan.append("Use concrete examples and state time/space complexity clearly while speaking.")

    if mcq_pct >= 75:
        strengths.append(f"Solid technical fundamentals in adaptive MCQs ({mcq_correct}/{mcq_total}, {mcq_pct}%).")
    elif mcq_results:
        weak_skills = [s["skill"] for s in skill_breakdown if s["accuracy_pct"] < 70]
        weak_areas.append(
            f"MCQ accuracy was {mcq_pct}%" + (f" — weakest in: {', '.join(weak_skills)}." if weak_skills else ".")
        )
        if weak_skills:
            action_plan.append(f"Take a fresh non-repeating quiz targeting {', '.join(weak_skills[:3])}.")

    strong_skills = [s["skill"] for s in skill_breakdown if s["accuracy_pct"] >= 80]
    if strong_skills:
        strengths.append(f"Top verified MCQ topics: {', '.join(strong_skills[:4])}.")

    if not strengths:
        strengths.append("Completed full voice + MCQ placement simulation end-to-end.")
    if not action_plan:
        action_plan.append("Schedule another full voice + MCQ simulation next week to maintain placement sharpness.")

    first_name = (student_name or "Candidate").split()[0]
    spoken_summary = (
        f"Congratulations {first_name}! Your placement evaluation is complete. "
        f"You scored {round(overall)} out of 100 overall, earning a grade of {grade}, "
        f"verdict: {verdict}. "
        f"Your voice interview averaged {round(voice_avg)} percent, "
        f"and your unique MCQ accuracy was {round(mcq_pct)} percent."
    )

    return {
        "overall_score": overall,
        "grade": grade,
        "verdict": verdict,
        "voice": {
            "questions_answered": len(voice_turns),
            "avg_score": voice_avg,
            "concept_avg": concept_avg,
            "depth_avg": depth_avg,
            "structure_avg": struct_avg,
        },
        "mcq": {
            "total": mcq_total,
            "correct": mcq_correct,
            "accuracy_pct": mcq_pct,
            "skill_breakdown": skill_breakdown,
        },
        "strengths": strengths,
        "weak_areas": weak_areas,
        "action_plan": action_plan,
        "spoken_summary": spoken_summary,
    }
