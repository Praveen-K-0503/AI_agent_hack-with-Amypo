"""
aura.qa.ats_analyzer
====================
Real-world 100-point Resume ATS Score Analyzer (100% local, zero external APIs).

Scoring Dimensions (Total = 100 points):
  1. Keyword & Role Alignment      (30 pts)
  2. Section Completeness          (20 pts)
  3. Quantified Impact & Verbs     (20 pts)
  4. Technical Depth & Breadth     (15 pts)
  5. Formatting & Readability      (15 pts)
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

_STRONG_VERBS = {
    "architected", "automated", "built", "configured", "created", "debugged", "deployed",
    "designed", "developed", "drove", "engineered", "enhanced", "established", "executed",
    "implemented", "improved", "increased", "integrated", "launched", "led", "maintained",
    "migrated", "modeled", "optimized", "orchestrated", "reduced", "refactored", "resolved",
    "scaled", "shipped", "simplified", "streamlined", "tested", "trained", "validated",
}

_SECTION_CHECKS: Dict[str, List[str]] = {
    "Summary / Objective": [r"\b(summary|objective|about\s+me|profile)\b"],
    "Education": [r"\b(education|academic|b\.?tech|b\.?e\.?|bachelor|university|college|cgpa|gpa)\b"],
    "Technical Skills": [r"\b(skills|technologies|tech\s+stack|tools|languages|frameworks)\b"],
    "Projects": [r"\b(projects?|capstone|portfolio)\b"],
    "Experience / Internships": [r"\b(experiences?|internships?|interns?|employment|work\s+history|work\s+experience|industrial\s+training|apprenticeship)\b"],
    "Certifications / Achievements": [r"\b(certifications?|achievements?|awards?|hackathons?|publications?|honors?)\b"],
}

_SKILL_CATEGORIES: Dict[str, List[str]] = {
    "Languages": ["Python", "Java", "C++", "C", "JavaScript", "TypeScript", "Go", "Rust", "SQL", "R"],
    "Web & API": ["React", "Next.js", "Node.js", "Express", "FastAPI", "Django", "Flask", "REST API", "GraphQL", "HTML", "CSS", "Tailwind"],
    "Data & AI": ["Machine Learning", "Deep Learning", "NLP", "PyTorch", "TensorFlow", "Scikit-learn", "Pandas", "NumPy", "XGBoost", "RAG", "LangChain", "OpenAI"],
    "Cloud & DevOps": ["Docker", "Kubernetes", "AWS", "GCP", "Azure", "Linux", "Git", "CI/CD", "Terraform", "GitHub Actions", "Redis"],
    "Databases": ["PostgreSQL", "MySQL", "SQLite", "MongoDB", "Firebase", "Supabase"],
    "CS Core": ["DSA", "System Design", "OOP", "DBMS", "Operating Systems", "Computer Networks"],
}

_METRIC_PATTERNS = [
    r"\b\d+(?:\.\d+)?\s*%",
    r"\b\d+(?:\.\d+)?\s*(?:x|X)\b",
    r"\b\d+(?:\.\d+)?\s*(?:ms|sec|seconds?|mins?|minutes?|hrs?|hours?|days?)\b",
    r"\b\d+[kKmMbB]?\+?\s*(?:users?|students?|requests?|records?|rows?|queries?|downloads?|customers?|endpoints?|tests?|problems?)\b",
    r"[\$₹€]\s*\d+(?:,\d{3})*(?:\.\d+)?[kKmMbB]?",
    r"\b(?:top|rank(?:ed)?|#)\s*\d+\b",
    r"\b\d{3,}\+?\s*(?:leetcode|hackerrank|codeforces|problems?)\b",
]


def _extract_contact(text: str) -> Dict[str, bool]:
    low = text.lower()
    return {
        "email": bool(re.search(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", text)),
        "phone": bool(re.search(r"(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3}\)?[\s-]?|\d{5}[\s-]?)\d{5,}", text)),
        "linkedin": "linkedin.com" in low or "linkedin" in low,
        "github": "github.com" in low or "github" in low,
        "leetcode": "leetcode.com" in low or "leetcode" in low,
    }


def _grade(score: float) -> str:
    if score >= 90:
        return "A+"
    if score >= 80:
        return "A"
    if score >= 70:
        return "B+"
    if score >= 60:
        return "B"
    if score >= 45:
        return "C"
    return "D"


def compute_ats_analysis(
    resume_text: str,
    extracted_skills: List[str],
    target_label: str,
    target_skills: List[str],
) -> Dict[str, Any]:
    text = (resume_text or "").strip()
    low = text.lower()
    words = re.findall(r"\b[a-zA-Z0-9+#._/-]+\b", text)
    word_count = len(words)
    bullet_lines = sum(1 for ln in text.splitlines() if re.match(r"^\s*[-•*▪●]\s+", ln))

    contact = _extract_contact(text)
    contact_hits = sum(1 for v in contact.values() if v)

    # ── 1. Keyword & Role Alignment (30 pts) ─────────────────────────────────
    resume_skills_low = {s.lower() for s in extracted_skills}
    matched_kw: List[str] = []
    missing_kw: List[str] = []
    for kw in target_skills:
        kl = kw.lower()
        in_text = bool(re.search(r"(?<![a-z0-9])" + re.escape(kl) + r"(?![a-z0-9])", low))
        if kl in resume_skills_low or in_text:
            matched_kw.append(kw)
        else:
            missing_kw.append(kw)

    kw_pct = round((len(matched_kw) / len(target_skills)) * 100.0, 1) if target_skills else 0.0
    kw_score = round((kw_pct / 100.0) * 30.0, 1)

    # ── 2. Section Completeness (20 pts) ─────────────────────────────────────
    present_sections: List[str] = []
    missing_sections: List[str] = []
    for sec_name, pats in _SECTION_CHECKS.items():
        if any(re.search(p, low) for p in pats):
            present_sections.append(sec_name)
        else:
            missing_sections.append(sec_name)

    sec_ratio = len(present_sections) / max(1, len(_SECTION_CHECKS))
    contact_bonus = min(1.0, contact_hits / 3.0)
    section_score = round(sec_ratio * 15.0 + contact_bonus * 5.0, 1)

    # ── 3. Quantified Impact & Action Verbs (20 pts) ─────────────────────────
    verbs_found = sorted({
        w.lower() for w in re.findall(r"\b[a-zA-Z]+\b", text) if w.lower() in _STRONG_VERBS
    })
    metric_hits: List[str] = []
    for pat in _METRIC_PATTERNS:
        metric_hits.extend(re.findall(pat, text))
    unique_metrics = len(set(m.strip().lower() for m in metric_hits))

    verb_pts = min(10.0, (len(verbs_found) / 6.0) * 10.0)
    metric_pts = min(10.0, (unique_metrics / 4.0) * 10.0)
    impact_score = round(verb_pts + metric_pts, 1)

    # ── 4. Technical Depth & Skills Breadth (15 pts) ─────────────────────────
    cat_covered = 0
    for _, sk_list in _SKILL_CATEGORIES.items():
        if any(s.lower() in resume_skills_low or re.search(r"\b" + re.escape(s.lower()) + r"\b", low) for s in sk_list):
            cat_covered += 1
    skill_cnt_pts = min(9.0, (len(extracted_skills) / 8.0) * 9.0)
    cat_pts = min(6.0, (cat_covered / 4.0) * 6.0)
    depth_score = round(skill_cnt_pts + cat_pts, 1)

    # ── 5. Formatting & Readability (15 pts) ─────────────────────────────────
    if 280 <= word_count <= 900:
        len_pts = 8.0
    elif 180 <= word_count < 280 or 900 < word_count <= 1200:
        len_pts = 5.5
    else:
        len_pts = 2.5

    bullet_pts = 4.0 if bullet_lines >= 5 else (2.5 if bullet_lines >= 2 else 1.0)
    email_phone_pts = 3.0 if (contact["email"] and contact["phone"]) else (1.5 if (contact["email"] or contact["phone"]) else 0.0)
    format_score = round(len_pts + bullet_pts + email_phone_pts, 1)

    total_score = round(min(100.0, kw_score + section_score + impact_score + depth_score + format_score), 1)
    grade = _grade(total_score)

    # ── Prioritized Actionable Recommendations ───────────────────────────────
    recommendations: List[Dict[str, str]] = []

    if missing_kw:
        recommendations.append({
            "priority": "high" if kw_pct < 65 else "medium",
            "category": "Keywords",
            "message": f"Add genuine project/skill mentions for missing target keywords: {', '.join(missing_kw[:6])}.",
        })
    if unique_metrics < 3:
        recommendations.append({
            "priority": "high",
            "category": "Impact Metrics",
            "message": f"Quantify your achievements! Found only {unique_metrics} metric(s). Add numbers like latency reduced (%), accuracy (%), users served, or problems solved.",
        })
    if len(verbs_found) < 5:
        recommendations.append({
            "priority": "medium",
            "category": "Action Verbs",
            "message": "Start bullet points with strong engineering verbs like Engineered, Optimized, Automated, Deployed, Scaled, or Reduced.",
        })
    for sec in missing_sections[:3]:
        recommendations.append({
            "priority": "high" if sec in ("Projects", "Technical Skills", "Education") else "medium",
            "category": "Structure",
            "message": f"Add a clearly labeled '{sec}' section so ATS parsers index your background accurately.",
        })
    if not contact["email"] or not contact["phone"]:
        recommendations.append({
            "priority": "high",
            "category": "Contact Info",
            "message": "Ensure both a professional email address and phone number appear at the top of your resume.",
        })
    if not contact["github"] and not contact["linkedin"] and not contact["leetcode"]:
        recommendations.append({
            "priority": "medium",
            "category": "Developer Links",
            "message": "Include clickable GitHub, LinkedIn, or LeetCode profile links so recruiters can verify your work.",
        })
    if word_count < 280:
        recommendations.append({
            "priority": "medium",
            "category": "Content Depth",
            "message": f"Resume is brief ({word_count} words). Aim for 350–750 words with detailed project architectures and outcomes.",
        })
    elif word_count > 950:
        recommendations.append({
            "priority": "low",
            "category": "Conciseness",
            "message": f"Resume is lengthy ({word_count} words). Tighten bullets to fit cleanly on 1–2 crisp, scannable pages.",
        })
    if bullet_lines < 4:
        recommendations.append({
            "priority": "low",
            "category": "Formatting",
            "message": "Use concise bullet points under Projects and Experience rather than long prose paragraphs.",
        })

    if not recommendations:
        recommendations.append({
            "priority": "low",
            "category": "Ready",
            "message": "Strong ATS readiness! Keep tailoring the top summary and project keywords for each specific job posting.",
        })

    # Flat suggestions list kept for backwards compatibility
    suggestions = [r["message"] for r in recommendations]

    return {
        "target": target_label,
        "score_label": "Weighted ATS Readiness Score (5-Dimension Analysis)",
        "ats_score": total_score,
        "grade": grade,
        "keyword_coverage_pct": kw_pct,
        "matched_keywords": matched_kw,
        "missing_keywords": missing_kw,
        "missing_sections": missing_sections,
        "present_sections": present_sections,
        "dimension_scores": [
            {"name": "Keyword & Role Match", "score": kw_score, "max": 30},
            {"name": "Section Completeness", "score": section_score, "max": 20},
            {"name": "Impact & Action Verbs", "score": impact_score, "max": 20},
            {"name": "Technical Depth", "score": depth_score, "max": 15},
            {"name": "Formatting & Clarity", "score": format_score, "max": 15},
        ],
        "contact_detected": contact,
        "word_count": word_count,
        "bullet_count": bullet_lines,
        "metrics_count": unique_metrics,
        "action_verbs_found": verbs_found[:10],
        "categories_covered": cat_covered,
        "recommendations": recommendations,
        "suggestions": suggestions,
        "analyzed_at": datetime.now(timezone.utc).isoformat(),
    }
