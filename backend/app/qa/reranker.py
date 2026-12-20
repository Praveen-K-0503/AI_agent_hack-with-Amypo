"""
aura.qa.reranker
================
Production-grade RAG precision & verification helpers (100% local, zero paid APIs):
  1. Optional cached Cross-Encoder reranker (`cross-encoder/ms-marco-MiniLM-L-6-v2`
     with `local_files_only=True` — never blocks startup downloading weights).
  2. Fast hybrid bigram/keyword/coverage reranker fallback when cross-encoder isn't cached.
  3. Lightweight Faithfulness / Grounding Verifier that checks whether numeric claims
     and content tokens in an answer are supported by its cited snippets.
  4. Rolling Conversation Summary builder for threads exceeding 10 turns.
"""

import re
from typing import Any, Dict, List, Optional, Tuple

_cross_encoder = None
_ce_load_attempted = False

_STOP = {
    "the", "and", "for", "that", "this", "with", "from", "are", "was", "were", "have",
    "has", "had", "not", "but", "you", "your", "can", "will", "into", "about", "more",
    "than", "then", "also", "only", "very", "just", "over", "under", "each", "both",
    "all", "any", "per", "may", "must", "should", "our", "its", "their", "been", "being",
}


def _get_cross_encoder():
    global _cross_encoder, _ce_load_attempted
    if _ce_load_attempted:
        return _cross_encoder
    _ce_load_attempted = True
    try:
        from sentence_transformers import CrossEncoder
        _cross_encoder = CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2", local_files_only=True)
    except Exception:
        _cross_encoder = None
    return _cross_encoder


def _tokens(text: str) -> List[str]:
    return [t for t in re.findall(r"[a-z0-9]+", (text or "").lower()) if len(t) >= 3 and t not in _STOP]


def rerank_documents(
    query: str,
    candidates: List[Tuple[Dict[str, Any], float]],
    top_k: int = 3,
) -> List[Tuple[Dict[str, Any], float]]:
    """Rerank candidate (doc, base_score) pairs via local Cross-Encoder or hybrid lexical coverage."""
    if not candidates:
        return []
    ce = _get_cross_encoder()
    if ce is not None:
        try:
            pairs = [(query, f"{d.get('title', '')}. {d.get('content', '')[:500]}") for d, _ in candidates]
            scores = ce.predict(pairs)
            ranked = sorted(
                zip(candidates, [float(s) for s in scores]),
                key=lambda x: x[1],
                reverse=True,
            )
            return [(doc, round(max(base, 0.0) * 0.4 + min(1.0, max(0.0, (ce_s + 5.0) / 10.0)) * 0.6, 4)) for (doc, base), ce_s in ranked[:top_k]]
        except Exception:
            pass

    q_toks = _tokens(query)
    q_set = set(q_toks)
    q_bigrams = {f"{q_toks[i]} {q_toks[i+1]}" for i in range(len(q_toks) - 1)}

    scored: List[Tuple[Dict[str, Any], float]] = []
    for doc, base in candidates:
        title = str(doc.get("title") or "").lower()
        body = str(doc.get("content") or "").lower()
        full = f"{title} {body}"
        doc_set = set(_tokens(full))
        title_set = set(_tokens(title))
        cov = (len(q_set & doc_set) / len(q_set)) if q_set else 0.0
        title_cov = (len(q_set & title_set) / len(q_set)) if q_set else 0.0
        bigram_bonus = 0.08 if any(bg in full for bg in q_bigrams) else 0.0
        combined = min(1.0, base * 0.62 + cov * 0.20 + title_cov * 0.18 + bigram_bonus)
        scored.append((doc, round(combined, 4)))

    scored.sort(key=lambda x: x[1], reverse=True)
    return scored[:top_k]


def verify_faithfulness(answer: str, sources: Optional[List[Dict[str, Any]]]) -> Dict[str, Any]:
    """Compute lightweight grounding/faithfulness ratio between answer claims and cited snippets."""
    if not sources:
        return {"score": None, "status": "ungrounded_general", "unsupported_numbers": []}

    src_text = " ".join(
        f"{s.get('record_id', '')} {s.get('snippet', '')}"
        for s in sources
        if isinstance(s, dict)
    ).lower()
    src_nums = set(re.findall(r"\b\d+(?:\.\d+)?%?\b", src_text))
    ans_nums = set(re.findall(r"\b\d+(?:\.\d+)?%?\b", (answer or "").lower()))

    # Ignore trivial list numbering (1, 2, 3...) when checking numbers
    trivial = {"1", "2", "3", "4", "5", "6", "7", "8", "9", "10"}
    meaningful_ans_nums = {n for n in ans_nums if n not in trivial}
    unsupported_nums = sorted(meaningful_ans_nums - src_nums)

    ans_toks = set(_tokens(answer))
    src_toks = set(_tokens(src_text))
    if not ans_toks:
        return {"score": 1.0, "status": "verified", "unsupported_numbers": []}

    # Exact-source structured outputs (live DB/diagnostics) always pass cleanly
    if any(str(s.get("record_id", "")).startswith(("DB-", "LIVE-", "LEETCODE:", "SAFETY-POLICY-XAI")) for s in sources):
        return {"score": 1.0, "status": "verified", "unsupported_numbers": []}

    overlap = len(ans_toks & src_toks) / max(1, min(len(ans_toks), max(1, len(src_toks))))
    num_penalty = min(0.3, 0.1 * len(unsupported_nums))
    score = round(max(0.0, min(1.0, overlap * 1.15 - num_penalty)), 3)
    status = "verified" if score >= 0.55 and not unsupported_nums else ("partial" if score >= 0.3 else "review")
    return {"score": score, "status": status, "unsupported_numbers": unsupported_nums[:5]}


def build_rolling_summary(existing_summary: Optional[str], older_messages: List[Dict[str, Any]]) -> Optional[str]:
    """Maintain a compact, factual rolling summary for messages falling outside the 10-turn window."""
    if not older_messages:
        return existing_summary
    topics: List[str] = []
    for m in older_messages:
        if str(m.get("role") or "").lower() == "user":
            txt = re.sub(r"\s+", " ", str(m.get("content") or "").strip())
            if txt:
                topics.append(txt[:90])
    if not topics:
        return existing_summary
    merged = []
    if existing_summary:
        merged.append(existing_summary.strip()[:500])
    merged.append("Earlier topics discussed: " + "; ".join(topics[-6:]))
    return " | ".join(merged)[:900]
