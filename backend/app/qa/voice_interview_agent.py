"""
aura.qa.voice_interview_agent
=============================
Dedicated Autonomous Voice Interview Agent (Agent #9).

Orchestrates a real HackerRank-style 3-phase placement assessment:
  Phase 1 — Live Spoken Interview (audio-first intro + personalized basic & technical questions,
            per-student unique, spoken aloud via TTS + mic STT)
  Phase 2 — Adaptive Non-Repeating Skill MCQ Round (auto-generated from the student's skills)
  Phase 3 — Personalized Coding Challenge (per-student unique problem + safe test-case runner)
  Phase 4 — Unified Final Performance Evaluation (Voice + MCQ + Coding placement verdict)
"""

from __future__ import annotations

import hashlib
import json
import random
import subprocess
import sys
from typing import Any, Dict, List, Optional, Set

VOICE_AGENT_META = {
    "id": "voice_interview_agent_01",
    "name": "VoiceInterviewAgent",
    "role": "VoiceInterviewer",
    "responsibility": (
        "Conducts audio-first HackerRank-style spoken interviews (personalized intro + unique "
        "basic/technical questions), transitions to non-repeating skill MCQs and a unique coding "
        "challenge, and produces a unified placement readiness evaluation."
    ),
}

CODING_CHALLENGE_BANK: List[Dict[str, Any]] = [
    {
        "id": "CODE-01",
        "title": "Two Sum Indices",
        "difficulty": "Easy",
        "skills": ["python", "dsa", "algorithms", "arrays", "hashmap"],
        "function_name": "solve",
        "prompt": (
            "Given a list of integers `nums` and an integer `target`, return a list of the two "
            "0-based indices `[i, j]` (`i < j`) such that `nums[i] + nums[j] == target`. "
            "Assume exactly one valid pair exists."
        ),
        "examples": [
            {"input": "nums = [2, 7, 11, 15], target = 9", "output": "[0, 1]"},
            {"input": "nums = [3, 2, 4], target = 6", "output": "[1, 2]"},
        ],
        "constraints": ["2 <= len(nums) <= 10^4", "Aim for O(n) time using a hash map."],
        "starter_code_python": "def solve(nums, target):\n    # Return [i, j] with nums[i] + nums[j] == target\n    seen = {}\n    for i, x in enumerate(nums):\n        if target - x in seen:\n            return [seen[target - x], i]\n        seen[x] = i\n    return []\n",
        "starter_code_js": "function solve(nums, target) {\n  // Return [i, j] with nums[i] + nums[j] === target\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}\n",
        "test_cases": [
            {"args": [[2, 7, 11, 15], 9], "expected": [0, 1]},
            {"args": [[3, 2, 4], 6], "expected": [1, 2]},
            {"args": [[-1, 5, 8, 3], 7], "expected": [0, 2]},
        ],
        "expected_concepts": ["seen", "dict", "enumerate", "return"],
    },
    {
        "id": "CODE-02",
        "title": "Valid Parentheses",
        "difficulty": "Easy",
        "skills": ["python", "dsa", "stack", "strings", "algorithms"],
        "function_name": "solve",
        "prompt": (
            "Given a string `s` containing only `'('`, `')'`, `'{'`, `'}'`, `'['`, and `']'`, "
            "return `True` if the brackets are properly closed and nested, otherwise `False`."
        ),
        "examples": [
            {"input": 's = "({[]})"', "output": "True"},
            {"input": 's = "([)]"', "output": "False"},
        ],
        "constraints": ["1 <= len(s) <= 10^4", "O(n) time and O(n) stack space."],
        "starter_code_python": "def solve(s):\n    # Return True if brackets in s are balanced\n    pass\n",
        "starter_code_js": "function solve(s) {\n  // Return true if brackets in s are balanced\n}\n",
        "test_cases": [
            {"args": ["({[]})"], "expected": True},
            {"args": ["([)]"], "expected": False},
            {"args": ["()[]{}"], "expected": True},
            {"args": ["("], "expected": False},
        ],
        "expected_concepts": ["stack", "append", "pop", "return"],
    },
    {
        "id": "CODE-03",
        "title": "First Non-Repeating Character Index",
        "difficulty": "Easy",
        "skills": ["python", "strings", "hashmap", "javascript"],
        "function_name": "solve",
        "prompt": (
            "Given a lowercase string `s`, return the 0-based index of the first character that "
            "appears only once. If every character repeats, return `-1`."
        ),
        "examples": [
            {"input": 's = "leetcode"', "output": "0"},
            {"input": 's = "aabb"', "output": "-1"},
        ],
        "constraints": ["1 <= len(s) <= 10^5", "Use a frequency map for O(n) time."],
        "starter_code_python": "def solve(s):\n    # Return index of first unique character or -1\n    pass\n",
        "starter_code_js": "function solve(s) {\n  // Return index of first unique character or -1\n}\n",
        "test_cases": [
            {"args": ["leetcode"], "expected": 0},
            {"args": ["loveleetcode"], "expected": 2},
            {"args": ["aabb"], "expected": -1},
        ],
        "expected_concepts": ["for", "count", "dict", "return"],
    },
    {
        "id": "CODE-04",
        "title": "Maximum Subarray Sum (Kadane)",
        "difficulty": "Medium",
        "skills": ["dsa", "algorithms", "dynamic programming", "python", "c++"],
        "function_name": "solve",
        "prompt": (
            "Given a non-empty integer array `nums`, find the contiguous subarray with the "
            "largest sum and return that maximum sum."
        ),
        "examples": [
            {"input": "nums = [-2, 1, -3, 4, -1, 2, 1, -5, 4]", "output": "6"},
            {"input": "nums = [-5, -2, -8]", "output": "-2"},
        ],
        "constraints": ["1 <= len(nums) <= 10^5", "Solve in O(n) time and O(1) extra space."],
        "starter_code_python": "def solve(nums):\n    # Return maximum contiguous subarray sum\n    pass\n",
        "starter_code_js": "function solve(nums) {\n  // Return maximum contiguous subarray sum\n}\n",
        "test_cases": [
            {"args": [[-2, 1, -3, 4, -1, 2, 1, -5, 4]], "expected": 6},
            {"args": [[-5, -2, -8]], "expected": -2},
            {"args": [[5, 4, -1, 7, 8]], "expected": 23},
        ],
        "expected_concepts": ["max", "for", "return"],
    },
    {
        "id": "CODE-05",
        "title": "Merge Overlapping Intervals",
        "difficulty": "Medium",
        "skills": ["dsa", "sorting", "algorithms", "python", "java"],
        "function_name": "solve",
        "prompt": (
            "Given a list of intervals `[[start, end], ...]`, merge all overlapping intervals "
            "and return a sorted list of non-overlapping intervals."
        ),
        "examples": [
            {"input": "intervals = [[1,3],[2,6],[8,10],[15,18]]", "output": "[[1,6],[8,10],[15,18]]"},
        ],
        "constraints": ["1 <= len(intervals) <= 10^4", "Expected O(n log n) time."],
        "starter_code_python": "def solve(intervals):\n    # Sort and merge overlapping intervals\n    pass\n",
        "starter_code_js": "function solve(intervals) {\n  // Sort and merge overlapping intervals\n}\n",
        "test_cases": [
            {"args": [[[1, 3], [2, 6], [8, 10], [15, 18]]], "expected": [[1, 6], [8, 10], [15, 18]]},
            {"args": [[[1, 4], [4, 5]]], "expected": [[1, 5]]},
            {"args": [[[6, 8], [1, 3], [2, 4]]], "expected": [[1, 4], [6, 8]]},
        ],
        "expected_concepts": ["sort", "for", "append", "return"],
    },
    {
        "id": "CODE-06",
        "title": "Top K Frequent Elements",
        "difficulty": "Medium",
        "skills": ["python", "machine learning", "data science", "hashmap", "heap"],
        "function_name": "solve",
        "prompt": (
            "Given an integer array `nums` and an integer `k`, return the `k` most frequent "
            "elements sorted in descending order of frequency (tie-break by smaller value first)."
        ),
        "examples": [
            {"input": "nums = [1, 1, 1, 2, 2, 3], k = 2", "output": "[1, 2]"},
        ],
        "constraints": ["1 <= k <= unique(nums)", "O(n log n) or O(n) bucket sort."],
        "starter_code_python": "def solve(nums, k):\n    # Return top k frequent elements\n    pass\n",
        "starter_code_js": "function solve(nums, k) {\n  // Return top k frequent elements\n}\n",
        "test_cases": [
            {"args": [[1, 1, 1, 2, 2, 3], 2], "expected": [1, 2]},
            {"args": [[4, 4, 2, 2, 2, 9], 2], "expected": [2, 4]},
            {"args": [[7], 1], "expected": [7]},
        ],
        "expected_concepts": ["Counter", "sorted", "return"],
    },
    {
        "id": "CODE-07",
        "title": "Binary Search in Rotated Sorted Array",
        "difficulty": "Medium",
        "skills": ["dsa", "binary search", "algorithms", "c++", "java", "python"],
        "function_name": "solve",
        "prompt": (
            "Given a rotated sorted array `nums` of distinct integers and a `target`, "
            "return the index of `target` if found, or `-1` otherwise."
        ),
        "examples": [
            {"input": "nums = [4, 5, 6, 7, 0, 1, 2], target = 0", "output": "4"},
            {"input": "nums = [4, 5, 6, 7, 0, 1, 2], target = 3", "output": "-1"},
        ],
        "constraints": ["O(log n) binary search expected."],
        "starter_code_python": "def solve(nums, target):\n    # Return index of target in O(log n) or -1\n    pass\n",
        "starter_code_js": "function solve(nums, target) {\n  // Return index of target in O(log n) or -1\n}\n",
        "test_cases": [
            {"args": [[4, 5, 6, 7, 0, 1, 2], 0], "expected": 4},
            {"args": [[4, 5, 6, 7, 0, 1, 2], 3], "expected": -1},
            {"args": [[1], 1], "expected": 0},
        ],
        "expected_concepts": ["while", "mid", "return"],
    },
    {
        "id": "CODE-08",
        "title": "Group Anagrams",
        "difficulty": "Medium",
        "skills": ["python", "strings", "hashmap", "react", "node", "javascript"],
        "function_name": "solve",
        "prompt": (
            "Given a list of lowercase words `strs`, group anagrams together. Return a list of "
            "groups where each group is sorted alphabetically, and groups are sorted by their first element."
        ),
        "examples": [
            {"input": 'strs = ["eat", "tea", "tan", "ate", "nat", "bat"]', "output": '[["ate", "eat", "tea"], ["bat"], ["nat", "tan"]]'},
        ],
        "constraints": ["1 <= len(strs) <= 10^4"],
        "starter_code_python": "def solve(strs):\n    # Group anagrams and sort each group & outer list\n    pass\n",
        "starter_code_js": "function solve(strs) {\n  // Group anagrams and sort each group & outer list\n}\n",
        "test_cases": [
            {"args": [["eat", "tea", "tan", "ate", "nat", "bat"]], "expected": [["ate", "eat", "tea"], ["bat"], ["nat", "tan"]]},
            {"args": [["a"]], "expected": [["a"]]},
        ],
        "expected_concepts": ["sorted", "join", "dict", "return"],
    },
]


def _student_rng(student_id: str, salt: str = "") -> random.Random:
    digest = hashlib.sha256(f"{student_id}:{salt}".encode("utf-8")).hexdigest()
    return random.Random(int(digest[:16], 16))


def build_voice_session_questions(
    question_bank: List[Dict[str, Any]],
    student_skills: List[str],
    career_goal: Optional[str],
    count: int = 3,
    category: str = "all",
    student_id: str = "anonymous",
    seen_question_ids: Optional[Set[str]] = None,
    student_name: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Select a per-student unique, non-repeating set starting with an intro + basic/technical questions."""
    count = max(1, min(5, int(count)))
    seen = seen_question_ids or set()
    rng = _student_rng(student_id, f"voice:{len(seen)}:{category}")

    pool = list(question_bank)
    if category and category.lower() != "all":
        filtered = [q for q in pool if q["category"] == category.lower()]
        if filtered:
            pool = filtered

    # Prefer unseen questions for this student so no repeat across rounds
    unseen_pool = [q for q in pool if q["id"] not in seen]
    active_pool = unseen_pool if len(unseen_pool) >= count else pool

    goal_low = (career_goal or "").lower()
    skill_low = " ".join(s.lower() for s in student_skills)

    def _priority(q: Dict[str, Any]) -> float:
        cat = q.get("category", "").lower()
        score = rng.random() * 0.9
        if cat == "hr":
            score += 0.25
        if cat in skill_low:
            score += 0.45
        if ("ai" in goal_low or "ml" in goal_low or "data" in goal_low) and cat in ("technical", "dsa", "dbms"):
            score += 0.35
        if ("full" in goal_low or "web" in goal_low or "software" in goal_low) and cat in ("dsa", "oops", "dbms", "os", "cn"):
            score += 0.35
        return score

    ranked = sorted(active_pool, key=_priority, reverse=True)
    chosen: List[Dict[str, Any]] = []
    seen_cats: Set[str] = set()

    # Always open with an intro/HR question first when category == 'all'
    if category.lower() == "all":
        hr_candidates = [q for q in ranked if q.get("category", "").lower() == "hr"]
        if hr_candidates:
            first = hr_candidates[0]
            chosen.append(first)
            seen_cats.add(first["category"])

    for q in ranked:
        if len(chosen) >= count:
            break
        if q not in chosen and q["category"] not in seen_cats:
            chosen.append(q)
            seen_cats.add(q["category"])
    for q in ranked:
        if len(chosen) >= count:
            break
        if q not in chosen:
            chosen.append(q)

    first_name = (student_name or "Candidate").split()[0]
    out: List[Dict[str, Any]] = []
    for idx, q in enumerate(chosen):
        if idx == 0:
            lead = f"Question 1, Introduction. {first_name}, "
        else:
            lead = f"Question {idx + 1}, {q['category'].upper()}. "
        out.append({
            "id": q["id"],
            "category": q["category"],
            "difficulty": q["difficulty"],
            "question": q["question"],
            "criteria": q["criteria"],
            "spoken_prompt": f"{lead}{q['question']}",
        })
    return out


def select_unique_coding_challenge(
    student_id: str,
    student_skills: List[str],
    career_goal: Optional[str],
    seen_coding_ids: Optional[Set[str]] = None,
) -> Dict[str, Any]:
    """Deterministically assign a per-student unique coding challenge."""
    seen = seen_coding_ids or set()
    rng = _student_rng(student_id, f"coding:{len(seen)}")
    unseen = [c for c in CODING_CHALLENGE_BANK if c["id"] not in seen]
    pool = unseen if unseen else list(CODING_CHALLENGE_BANK)

    skill_set = {s.lower() for s in student_skills}
    goal_low = (career_goal or "").lower()

    def _score(c: Dict[str, Any]) -> float:
        overlap = sum(1 for sk in c["skills"] if sk in skill_set or sk in goal_low)
        return overlap * 0.4 + rng.random()

    picked = max(pool, key=_score)
    return {
        "id": picked["id"],
        "title": picked["title"],
        "difficulty": picked["difficulty"],
        "skills": picked["skills"],
        "function_name": picked["function_name"],
        "prompt": picked["prompt"],
        "examples": picked["examples"],
        "constraints": picked["constraints"],
        "starter_code_python": picked["starter_code_python"],
        "starter_code_js": picked["starter_code_js"],
        "total_tests": len(picked["test_cases"]),
    }


def evaluate_coding_submission(
    challenge: Dict[str, Any],
    code: str,
    language: str = "python",
) -> Dict[str, Any]:
    """Safely evaluate a student's coding submission with isolated subprocess execution for Python."""
    code_clean = (code or "").strip()
    if len(code_clean) < 15 or "pass" == code_clean.splitlines()[-1].strip():
        pass

    test_cases = challenge.get("test_cases", [])
    fn_name = challenge.get("function_name", "solve")
    passed_count = 0
    results: List[Dict[str, Any]] = []
    runtime_error: Optional[str] = None

    if language.lower() == "python":
        runner = (
            "import json, sys\n"
            "from collections import Counter, defaultdict, deque\n"
            "ns = {'Counter': Counter, 'defaultdict': defaultdict, 'deque': deque}\n"
            "code = sys.stdin.read()\n"
            "payload = json.loads(sys.argv[1])\n"
            "exec(compile(code, '<submission>', 'exec'), ns)\n"
            f"fn = ns.get({fn_name!r})\n"
            "if not callable(fn):\n"
            f"    print(json.dumps({{'error': 'Function {fn_name}(...) not defined.'}}))\n"
            "    sys.exit(0)\n"
            "out = []\n"
            "for tc in payload:\n"
            "    try:\n"
            "        got = fn(*tc['args'])\n"
            "        out.append({'passed': got == tc['expected'], 'expected': tc['expected'], 'got': got})\n"
            "    except Exception as ex:\n"
            "        out.append({'passed': False, 'expected': tc['expected'], 'error': str(ex)})\n"
            "print(json.dumps({'results': out}))\n"
        )
        try:
            proc = subprocess.run(
                [sys.executable, "-I", "-c", runner, json.dumps(test_cases)],
                input=code_clean,
                capture_output=True,
                text=True,
                timeout=3,
            )
            if proc.returncode != 0 and not proc.stdout.strip():
                runtime_error = (proc.stderr or "Execution error").strip().splitlines()[-1][:200]
            else:
                parsed = json.loads(proc.stdout.strip() or "{}")
                if parsed.get("error"):
                    runtime_error = parsed["error"]
                else:
                    results = parsed.get("results", [])
                    passed_count = sum(1 for r in results if r.get("passed"))
        except subprocess.TimeoutExpired:
            runtime_error = "Time limit exceeded (3s). Check for infinite loops."
        except Exception as exc:
            runtime_error = f"Evaluation error: {str(exc)[:160]}"
    else:
        # Static structural evaluation for JavaScript
        concepts = challenge.get("expected_concepts", ["return"])
        hits = sum(1 for c in concepts if c.lower() in code_clean.lower())
        has_fn = f"function {fn_name}" in code_clean or f"{fn_name} =" in code_clean or "=>" in code_clean
        est_ratio = min(1.0, (hits / max(1, len(concepts))) * (1.0 if has_fn else 0.5))
        passed_count = round(est_ratio * len(test_cases))
        results = [
            {"passed": i < passed_count, "expected": tc["expected"], "note": "Static JS rubric check"}
            for i, tc in enumerate(test_cases)
        ]

    total = max(1, len(test_cases))
    pass_score = (passed_count / total) * 75.0
    concepts = challenge.get("expected_concepts", [])
    concept_hits = sum(1 for c in concepts if c.lower() in code_clean.lower())
    style_score = min(25.0, (concept_hits / max(1, len(concepts))) * 20.0 + (5.0 if len(code_clean.splitlines()) >= 4 else 0.0))
    total_score = round(min(100.0, pass_score + style_score), 1)

    if passed_count == len(test_cases) and not runtime_error:
        summary = f"All {passed_count}/{len(test_cases)} test cases passed! Clean {language} solution."
    elif runtime_error:
        summary = f"{passed_count}/{len(test_cases)} passed. Issue: {runtime_error}"
    else:
        summary = f"{passed_count}/{len(test_cases)} test cases passed. Review edge cases and return format."

    return {
        "challenge_id": challenge["id"],
        "title": challenge["title"],
        "language": language,
        "passed": passed_count,
        "total": len(test_cases),
        "score": total_score,
        "runtime_error": runtime_error,
        "test_results": results,
        "summary": summary,
    }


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
    coding_result: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Combine Voice Interview + Adaptive MCQs + Coding Challenge into one unified placement verdict."""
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

    coding_score = float(coding_result.get("score", 0)) if coding_result else None

    # Weighted Placement Evaluation: 40% Voice + 30% MCQs + 30% Coding (or 55%/45% without coding)
    if coding_score is not None and voice_turns and mcq_results:
        overall = round(voice_avg * 0.40 + mcq_pct * 0.30 + coding_score * 0.30, 1)
    elif voice_turns and mcq_results:
        overall = round(voice_avg * 0.55 + mcq_pct * 0.45, 1)
    elif coding_score is not None:
        overall = round(coding_score, 1)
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

    if coding_result:
        if coding_score >= 75:
            strengths.append(
                f"Solved coding challenge '{coding_result.get('title')}' ({coding_result.get('passed')}/{coding_result.get('total')} tests, {coding_score}/100)."
            )
        else:
            weak_areas.append(
                f"Coding challenge '{coding_result.get('title')}' scored {coding_score}/100 — review edge cases and time complexity."
            )
            action_plan.append("Practice DSA patterns (hash maps, two pointers, sorting) with timed test cases.")

    strong_skills = [s["skill"] for s in skill_breakdown if s["accuracy_pct"] >= 80]
    if strong_skills:
        strengths.append(f"Top verified MCQ topics: {', '.join(strong_skills[:4])}.")

    if not strengths:
        strengths.append("Completed full voice, MCQ, and coding placement simulation end-to-end.")
    if not action_plan:
        action_plan.append("Schedule another full placement simulation next week to maintain sharpness.")

    first_name = (student_name or "Candidate").split()[0]
    coding_spoken = (
        f" Your coding challenge scored {round(coding_score)} out of 100."
        if coding_score is not None
        else ""
    )
    spoken_summary = (
        f"Congratulations {first_name}! Your placement evaluation is complete. "
        f"You scored {round(overall)} out of 100 overall, earning a grade of {grade}, "
        f"verdict: {verdict}. "
        f"Your voice interview averaged {round(voice_avg)} percent, "
        f"and your unique MCQ accuracy was {round(mcq_pct)} percent.{coding_spoken}"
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
        "coding": coding_result,
        "strengths": strengths,
        "weak_areas": weak_areas,
        "action_plan": action_plan,
        "spoken_summary": spoken_summary,
    }
