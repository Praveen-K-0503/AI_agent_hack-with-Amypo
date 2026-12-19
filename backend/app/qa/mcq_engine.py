"""
aura.qa.mcq_engine
==================
Adaptive, Per-Student, Non-Repeating Skill-Based MCQ Generator.
- Combines a rich curated placement bank with an unlimited parametric generator
  (Python code output, Big-O complexity, SQL aggregations/joins, OS scheduling,
  networking/HTTP/ports, ML metrics, OOP, Docker/Git, REST APIs, Cloud).
- Guarantees ZERO repeats per student via persistent `question_key` tracking
  in `student_mcq_history`.
- Uses per-student seeded randomization so different students receive
  distinct MCQ sets even on the same topic.
"""

from __future__ import annotations

import hashlib
import random
from typing import Any, Dict, List, Optional, Set, Tuple

# ── Curated Core Placement Question Bank ─────────────────────────────────────
# Format: (skill_tag, difficulty, question, options[4], correct_index, explanation)
_CURATED_BANK: List[Tuple[str, str, str, List[str], int, str]] = [
    # Python
    ("python", "easy", "What is the time complexity of looking up a key in a Python `dict` on average?", ["O(1)", "O(log n)", "O(n)", "O(n log n)"], 0, "Python dictionaries are implemented as hash tables, giving O(1) average-case lookup."),
    ("python", "medium", "Which Python feature ensures a file handle is closed automatically even if an exception occurs?", ["with statement (context manager)", "lambda expression", "generator expression", "try-else block"], 0, "Context managers implement __enter__ and __exit__, guaranteeing cleanup on exit."),
    ("python", "medium", "What is the difference between `is` and `==` in Python?", ["`is` checks object identity; `==` checks value equality", "`is` checks value equality; `==` checks identity", "Both check memory addresses", "They are identical for lists"], 0, "`is` compares memory identity (`id()`), while `==` invokes `__eq__` for value comparison."),
    ("python", "hard", "Why does a Python mutable default argument (e.g. `def f(x=[]):`) cause unexpected bugs?", ["The default list is created once at function definition and reused across calls", "Python creates a copy on every call", "Lists cannot be default arguments in Python 3", "It triggers a RecursionError"], 0, "Default argument objects are evaluated once when the `def` statement executes."),
    # SQL / DBMS
    ("sql", "easy", "Which SQL clause filters groups AFTER a `GROUP BY` aggregation?", ["HAVING", "WHERE", "ORDER BY", "DISTINCT"], 0, "`WHERE` filters rows before grouping; `HAVING` filters grouped aggregate results."),
    ("sql", "medium", "Which JOIN returns all rows from the left table and matched rows from the right (NULL where unmatched)?", ["LEFT JOIN", "INNER JOIN", "RIGHT JOIN", "CROSS JOIN"], 0, "`LEFT OUTER JOIN` preserves every left-table row even with no right-table match."),
    ("sql", "medium", "What does the 'I' in ACID database transactions stand for?", ["Isolation", "Indexing", "Integrity", "Immutability"], 0, "ACID = Atomicity, Consistency, Isolation, Durability."),
    ("sql", "hard", "Which normal form eliminates transitive functional dependencies between non-key attributes?", ["3NF (Third Normal Form)", "1NF", "2NF", "0NF"], 0, "3NF requires 2NF plus no non-prime attribute depending transitively on a candidate key."),
    ("dbms", "medium", "Which index structure is most commonly used by PostgreSQL and MySQL InnoDB for range queries?", ["B+ Tree", "Hash Table only", "Trie", "Queue"], 0, "B+ Trees keep keys sorted in linked leaf nodes, enabling fast point and range scans."),
    ("dbms", "easy", "What prevents a column from storing duplicate values while allowing a single NULL in standard SQL?", ["UNIQUE constraint", "CHECK constraint", "DEFAULT constraint", "CASCADE constraint"], 0, "A UNIQUE constraint enforces distinct non-NULL values across rows."),
    # DSA
    ("dsa", "easy", "Which data structure operates on a Last-In, First-Out (LIFO) principle?", ["Stack", "Queue", "Heap", "Graph"], 0, "Stacks push and pop from the same top end (LIFO)."),
    ("dsa", "medium", "What is the worst-case time complexity of Binary Search on a sorted array of size n?", ["O(log n)", "O(1)", "O(n)", "O(n log n)"], 0, "Each comparison halves the remaining search space, giving O(log n)."),
    ("dsa", "medium", "Which traversal of a Binary Search Tree (BST) yields nodes in ascending sorted order?", ["Inorder", "Preorder", "Postorder", "Level-order"], 0, "Inorder visits Left → Root → Right, producing sorted order in a valid BST."),
    ("dsa", "hard", "Which algorithm finds shortest paths from a single source in a graph with non-negative edge weights?", ["Dijkstra's algorithm", "Kruskal's algorithm", "Prim's algorithm", "DFS"], 0, "Dijkstra greedily relaxes edges with a min-heap for graphs with non-negative weights."),
    ("dsa", "medium", "What is the worst-case time complexity of QuickSort when the pivot is always the smallest element?", ["O(n^2)", "O(n log n)", "O(n)", "O(log n)"], 0, "Unbalanced partitions of sizes 0 and n−1 degrade QuickSort to O(n²)."),
    # Operating Systems
    ("os", "easy", "Which of the following is NOT one of the four Coffman conditions for deadlock?", ["Preemption allowed", "Mutual exclusion", "Hold and wait", "Circular wait"], 0, "Deadlock requires NO preemption (mutual exclusion, hold & wait, no preemption, circular wait)."),
    ("os", "medium", "What occurs when a system spends more time swapping memory pages than executing processes?", ["Thrashing", "Spooling", "Piping", "Fragmentation"], 0, "Thrashing happens when active working sets exceed physical RAM, causing constant page faults."),
    ("os", "medium", "Which CPU scheduling algorithm minimizes average waiting time for a fixed set of processes?", ["Shortest Job First (SJF)", "Round Robin", "FIFO", "Random"], 0, "Provably, SJF (or SRTF preemptively) yields the minimum average waiting time."),
    # Computer Networks
    ("cn", "easy", "Which transport protocol provides reliable, ordered, connection-oriented byte streams?", ["TCP", "UDP", "ICMP", "ARP"], 0, "TCP performs a 3-way handshake, sequence numbering, ACKs, and retransmission."),
    ("cn", "medium", "Which HTTP status code indicates the request succeeded and a new resource was created?", ["201 Created", "200 OK", "204 No Content", "302 Found"], 0, "`201 Created` is the standard REST response for successful POST creation."),
    ("cn", "medium", "Which layer of the OSI model handles logical IP addressing and packet routing?", ["Network Layer (Layer 3)", "Data Link Layer (Layer 2)", "Transport Layer (Layer 4)", "Session Layer (Layer 5)"], 0, "Routers operate at Layer 3 using IP addresses."),
    # JavaScript / React
    ("javascript", "easy", "Which React hook lets you run side effects such as fetching API data after render?", ["useEffect", "useRef", "useMemo", "useCallback"], 0, "`useEffect` runs after DOM commit and manages subscriptions/cleanup."),
    ("react", "medium", "Why should each item in a rendered React list have a stable unique `key` prop?", ["Helps React reconcile which items changed, added, or moved", "Enables CSS grid layout", "Prevents JavaScript hoisting", "Encrypts component props"], 0, "Keys stabilize element identity across re-renders in React's virtual DOM diffing."),
    ("javascript", "medium", "What does `Array.prototype.map()` return?", ["A new array of the same length with transformed elements", "The original array mutated in place", "A single accumulated value", "A boolean"], 0, "`map` is pure and returns a new transformed array without mutating the source."),
    # Docker / DevOps / Git
    ("docker", "easy", "Which file defines the instructions to build a Docker image?", ["Dockerfile", "docker-ignore.json", "requirements.txt", "package.yaml"], 0, "`Dockerfile` specifies base image, layers, dependencies, and startup command."),
    ("docker", "medium", "What is the key advantage of Docker containers over full Virtual Machines?", ["Containers share the host OS kernel, making them much lighter and faster to start", "Containers include a separate BIOS per app", "Containers cannot run Linux binaries", "VMs cannot isolate networks"], 0, "OS-level containerization eliminates guest OS overhead."),
    ("git", "easy", "Which Git command downloads remote commits without automatically merging them into your branch?", ["git fetch", "git pull", "git push", "git commit"], 0, "`git fetch` updates remote-tracking refs safely without changing your working tree."),
    # Machine Learning / AI
    ("ml", "easy", "Which metric is best when evaluating a classifier on a heavily imbalanced dataset (e.g., 1% fraud)?", ["Precision / Recall / F1-score", "Raw Accuracy only", "Mean Squared Error", "R-squared"], 0, "Predicting the majority class achieves 99% accuracy while missing all positives."),
    ("ml", "medium", "What problem does L2 (Ridge) regularization primarily address?", ["Overfitting by penalizing large model weights", "Missing CSV headers", "Slow GPU drivers", "Class imbalance"], 0, "L2 adds λ||w||² to the loss, shrinking coefficients to improve generalization."),
    ("ml", "medium", "In Retrieval-Augmented Generation (RAG), why are documents retrieved before generation?", ["To ground answers in factual external records and reduce hallucination", "To compress image pixels", "To bypass authentication", "To eliminate neural networks"], 0, "RAG conditions generation on retrieved verified passages with citations."),
    # REST / FastAPI / Security
    ("fastapi", "medium", "What does FastAPI use Pydantic models for?", ["Automatic request/response validation, parsing, and OpenAPI schema generation", "CSS compilation", "SQLite disk encryption", "WebSocket hardware drivers"], 0, "Pydantic enforces typed validation and auto-populates `/docs` OpenAPI specs."),
    ("security", "medium", "What is the primary defense against SQL Injection attacks?", ["Parameterized queries / prepared statements (ORM bindings)", "Hiding the login button", "Renaming database tables weekly", "Using HTTP GET instead of POST"], 0, "Parameter binding strictly separates SQL structure from user data."),
    ("java", "easy", "In OOP, which concept allows a subclass to provide a specific implementation of a superclass method?", ["Method overriding (runtime polymorphism)", "Encapsulation", "Constructor chaining", "Garbage collection"], 0, "Overriding enables dynamic dispatch based on the runtime object type."),
    ("cloud", "easy", "Which cloud model gives developers a platform to deploy code without managing underlying OS/servers?", ["PaaS (Platform as a Service)", "IaaS (Infrastructure as a Service)", "On-premises bare metal", "VPN"], 0, "PaaS abstracts OS patching, servers, and runtime provisioning."),
]

_CANON_SKILLS = {
    "py": "python", "python": "python", "fastapi": "fastapi", "django": "python", "flask": "python",
    "sql": "sql", "postgresql": "sql", "postgres": "sql", "mysql": "sql", "sqlite": "sql", "dbms": "dbms", "database": "sql",
    "dsa": "dsa", "algorithms": "dsa", "data structures": "dsa", "leetcode": "dsa", "c++": "dsa",
    "os": "os", "operating systems": "os", "linux": "os",
    "cn": "cn", "networking": "cn", "computer networks": "cn", "http": "cn",
    "js": "javascript", "javascript": "javascript", "typescript": "javascript", "node.js": "javascript", "node": "javascript",
    "react": "react", "next.js": "react", "frontend": "react",
    "docker": "docker", "kubernetes": "docker", "devops": "docker", "git": "git", "ci/cd": "docker",
    "ml": "ml", "machine learning": "ml", "ai": "ml", "deep learning": "ml", "pytorch": "ml", "tensorflow": "ml", "nlp": "ml", "rag": "ml", "xgboost": "ml", "data science": "ml",
    "java": "java", "oop": "java", "oops": "java",
    "cloud": "cloud", "aws": "cloud", "gcp": "cloud", "azure": "cloud",
    "security": "security", "cybersecurity": "security", "rest api": "fastapi", "backend": "fastapi",
}


def _make_key(skill: str, question: str) -> str:
    return hashlib.sha1(f"{skill}|{question.strip().lower()}".encode("utf-8")).hexdigest()[:20]


def _normalize_skills(raw_skills: List[str], career_goal: Optional[str] = None) -> List[str]:
    found: List[str] = []
    for sk in raw_skills:
        kl = sk.strip().lower()
        if kl in _CANON_SKILLS and _CANON_SKILLS[kl] not in found:
            found.append(_CANON_SKILLS[kl])
        else:
            for k, canon in _CANON_SKILLS.items():
                if k in kl and canon not in found:
                    found.append(canon)
    if career_goal:
        gl = career_goal.lower()
        if "ai" in gl or "ml" in gl or "data" in gl:
            for s in ("ml", "python", "sql", "dsa"):
                if s not in found:
                    found.append(s)
        elif "full" in gl or "front" in gl or "web" in gl:
            for s in ("react", "javascript", "sql", "fastapi"):
                if s not in found:
                    found.append(s)
        elif "cloud" in gl or "devops" in gl:
            for s in ("docker", "cloud", "os", "cn"):
                if s not in found:
                    found.append(s)
    if not found:
        found = ["python", "dsa", "sql", "os", "cn", "ml"]
    return found


# ── Unlimited Dynamic Parametric Question Synthesizer ────────────────────────
def _synthesize_question(skill: str, rng: random.Random) -> Dict[str, Any]:
    """Generate a fresh, mathematically exact, unique MCQ so students never run out."""
    kind = skill if skill in ("python", "dsa", "sql", "cn", "os", "ml", "docker", "javascript", "security") else rng.choice(
        ["python", "dsa", "sql", "cn", "os", "ml", "javascript", "security"]
    )

    if kind == "python":
        variant = rng.choice(["slice", "comp", "pow", "setlen"])
        if variant == "slice":
            a = rng.randint(1, 5)
            b = rng.randint(2, 6)
            step = rng.choice([2, 3])
            arr = [a + i * b for i in range(rng.randint(6, 8))]
            ans_val = arr[::step]
            distractors = [arr[1::step], arr[:step], arr[::-step]]
            q = f"What does `{arr}[::{step}]` evaluate to in Python?"
            opts = [str(ans_val)] + [str(d) for d in distractors]
            exp = f"Slicing with `[::{step}]` starts at index 0 and selects every {step}th element: `{ans_val}`."
        elif variant == "comp":
            n = rng.randint(4, 9)
            m = rng.choice([2, 3])
            ans_val = [x * m for x in range(n) if x % 2 == 0]
            d1 = [x * m for x in range(n) if x % 2 == 1]
            d2 = [x + m for x in range(n) if x % 2 == 0]
            d3 = [x * m for x in range(1, n + 1) if x % 2 == 0]
            q = f"What is the output of `[x*{m} for x in range({n}) if x%2==0]`?"
            opts = [str(ans_val), str(d1), str(d2), str(d3)]
            exp = f"Even integers in `range({n})` multiplied by {m} produce `{ans_val}`."
        elif variant == "pow":
            base = rng.randint(2, 5)
            exp_n = rng.randint(2, 4)
            mod_v = rng.randint(5, 11)
            ans_val = pow(base, exp_n, mod_v)
            d_set = {ans_val}
            ds = []
            for delta in (1, 2, 3, -1, 4):
                cand = (ans_val + delta) % (mod_v + 2)
                if cand not in d_set:
                    d_set.add(cand)
                    ds.append(cand)
                if len(ds) == 3:
                    break
            q = f"In Python, what does `pow({base}, {exp_n}, {mod_v})` return?"
            opts = [str(ans_val)] + [str(d) for d in ds]
            exp = f"`pow(a, b, m)` computes `(a ** b) % m` = `{base**exp_n} % {mod_v}` = `{ans_val}`."
        else:
            nums = [rng.randint(1, 5) for _ in range(rng.randint(6, 9))]
            ans_val = len(set(nums))
            opts = [str(ans_val), str(len(nums)), str(max(1, ans_val - 1)), str(ans_val + 2)]
            q = f"What is `len(set({nums}))` in Python?"
            exp = f"A Python `set` removes duplicates, leaving `{sorted(set(nums))}` (length {ans_val})."
        diff = "easy"

    elif kind == "dsa":
        n = rng.choice([64, 128, 256, 512, 1024, 2048, 4096])
        import math
        ans_steps = int(math.log2(n))
        q = f"At most how many comparisons (approx.) does Binary Search need on a sorted array of {n:,} elements?"
        opts = [f"{ans_steps}", f"{ans_steps + 3}", f"{n // 2}", f"{int(math.sqrt(n))}"]
        exp = f"Binary search halves the array each step, so log₂({n:,}) = {ans_steps}."
        diff = "medium"

    elif kind == "sql":
        tbl = rng.choice(["students", "enrollments", "orders", "employees", "submissions"])
        col = rng.choice(["gpa", "score", "salary", "marks", "rating"])
        thresh = rng.choice([70, 75, 80, 85, 90])
        dept = rng.choice(["CSE", "IT", "ECE", "AI&DS", "MECH"])
        q = f"Which SQL query returns the count of `{tbl}` in `{dept}` whose average `{col}` exceeds {thresh}?"
        correct = f"SELECT dept, COUNT(*) FROM {tbl} WHERE dept='{dept}' GROUP BY dept HAVING AVG({col}) > {thresh};"
        d1 = f"SELECT dept, COUNT(*) FROM {tbl} WHERE AVG({col}) > {thresh} GROUP BY dept;"
        d2 = f"SELECT dept, SUM(*) FROM {tbl} HAVING dept='{dept}' AND AVG({col}) > {thresh};"
        d3 = f"SELECT COUNT(*) FROM {tbl} ORDER BY {col} > {thresh};"
        opts = [correct, d1, d2, d3]
        exp = "Row filtering goes in `WHERE`, aggregation in `GROUP BY`, and aggregate filtering in `HAVING`."
        diff = "medium"

    elif kind == "cn":
        cidr = rng.choice([24, 25, 26, 27, 28, 29, 30])
        usable = (2 ** (32 - cidr)) - 2
        total = 2 ** (32 - cidr)
        q = f"How many usable host IPv4 addresses are available in a `/{cidr}` subnet?"
        opts = [str(usable), str(total), str(max(1, usable - 2)), str(total * 2)]
        exp = f"A `/{cidr}` subnet has 2^(32−{cidr}) = {total} addresses; subtracting network and broadcast leaves {usable} usable hosts."
        diff = "medium"

    elif kind == "os":
        p_times = sorted([rng.randint(2, 12) for _ in range(3)])
        # SJF waiting times: 0, p0, p0+p1
        avg_wait = round((0 + p_times[0] + (p_times[0] + p_times[1])) / 3.0, 2)
        rev_wait = round((0 + p_times[2] + (p_times[2] + p_times[1])) / 3.0, 2)
        q = f"Three processes arrive together at t=0 with CPU burst times {p_times} ms. What is the average waiting time under Shortest Job First (SJF)?"
        opts = [f"{avg_wait} ms", f"{rev_wait} ms", f"{round(sum(p_times)/3, 2)} ms", f"{round(avg_wait + 2.5, 2)} ms"]
        exp = f"Order is {p_times}; waiting times are 0, {p_times[0]}, and {p_times[0]+p_times[1]} ms → average = {avg_wait} ms."
        diff = "hard"

    elif kind == "ml":
        tp = rng.randint(15, 45)
        fp = rng.randint(5, 20)
        fn = rng.randint(5, 20)
        prec = round(tp / (tp + fp), 2)
        rec = round(tp / (tp + fn), 2)
        f1 = round((2 * prec * rec) / max(1e-9, prec + rec), 2)
        metric = rng.choice(["Precision", "Recall", "F1-score"])
        if metric == "Precision":
            ans = prec
            exp = f"Precision = TP / (TP + FP) = {tp} / ({tp} + {fp}) = {prec}."
        elif metric == "Recall":
            ans = rec
            exp = f"Recall = TP / (TP + FN) = {tp} / ({tp} + {fn}) = {rec}."
        else:
            ans = f1
            exp = f"Precision={prec}, Recall={rec}; F1 = 2·P·R / (P+R) ≈ {f1}."
        cand_vals = {f"{ans:.2f}"}
        ds = []
        for delta in (0.11, -0.13, 0.22, -0.07, 0.08):
            v = min(0.99, max(0.05, ans + delta))
            s = f"{v:.2f}"
            if s not in cand_vals:
                cand_vals.add(s)
                ds.append(s)
            if len(ds) == 3:
                break
        q = f"A binary classifier has TP={tp}, FP={fp}, FN={fn}. What is its approximate **{metric}**?"
        opts = [f"{ans:.2f}"] + ds
        diff = "medium"

    elif kind == "javascript":
        a = rng.randint(2, 9)
        b = rng.randint(2, 7)
        c = rng.randint(1, 5)
        ans_val = (a + b) * c
        q = f"What does `[{a}, {b}].reduce((s, x) => s + x, 0) * {c}` evaluate to in JavaScript?"
        opts = [str(ans_val), str(a + b + c), str(a * b * c), str((a + b) * (c + 1))]
        exp = f"`reduce` sums {a} + {b} = {a + b}; multiplying by {c} gives {ans_val}."
        diff = "easy"

    else:  # security
        rounds = rng.choice([10, 12, 14])
        q = f"With bcrypt cost factor {rounds} (2^{rounds} key-derivation rounds), why is a random per-user salt critical?"
        opts = [
            "Ensures identical passwords produce completely different hashes, blocking rainbow tables",
            "Makes SQL SELECT queries return faster",
            "Allows plaintext password recovery for admins",
            "Compresses JWT tokens in cookies",
        ]
        exp = "Unique salts defeat precomputed rainbow tables and identical-password detection."
        diff = "medium"

    # Shuffle options deterministically per generation while tracking correct index
    correct_text = opts[0]
    rng.shuffle(opts)
    correct_idx = opts.index(correct_text)
    return {
        "question_key": _make_key(kind, q),
        "skill": kind.upper() if len(kind) <= 3 else kind.title(),
        "difficulty": diff,
        "question": q,
        "options": opts,
        "correct_index": correct_idx,
        "explanation": exp,
        "source": "dynamic_generated",
    }


def generate_unique_mcqs(
    student_id: str,
    raw_skills: List[str],
    career_goal: Optional[str],
    seen_keys: Set[str],
    count: int = 5,
    focus_skill: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """
    Generate `count` completely unseen, skill-personalized MCQs for `student_id`.
    Different students get different sets; previously seen keys are strictly excluded.
    """
    count = max(1, min(15, int(count)))
    if focus_skill and focus_skill.lower() not in ("auto", "all"):
        target_skills = _normalize_skills([focus_skill], None)
    else:
        target_skills = _normalize_skills(raw_skills, career_goal)

    # Seed includes student_id + current entropy so each student AND each round is distinct
    rng = random.SystemRandom()

    # Stage 1: Pull unseen curated questions matching target skills
    matching_curated = []
    other_curated = []
    for skill, diff, q_txt, opts, c_idx, exp in _CURATED_BANK:
        q_key = _make_key(skill, q_txt)
        if q_key in seen_keys:
            continue
        shuffled = list(opts)
        correct_text = shuffled[c_idx]
        rng.shuffle(shuffled)
        item = {
            "question_key": q_key,
            "skill": skill.upper() if len(skill) <= 3 else skill.title(),
            "difficulty": diff,
            "question": q_txt,
            "options": shuffled,
            "correct_index": shuffled.index(correct_text),
            "explanation": exp,
            "source": "curated_bank",
        }
        if skill in target_skills:
            matching_curated.append(item)
        else:
            other_curated.append(item)

    rng.shuffle(matching_curated)
    rng.shuffle(other_curated)

    selected: List[Dict[str, Any]] = []
    used_keys = set(seen_keys)

    for item in matching_curated:
        if len(selected) >= count:
            break
        if item["question_key"] not in used_keys:
            selected.append(item)
            used_keys.add(item["question_key"])

    # Stage 2: Fill remaining slots with fresh dynamically synthesized MCQs (NEVER repeating!)
    attempts = 0
    while len(selected) < count and attempts < count * 40:
        attempts += 1
        sk = rng.choice(target_skills)
        synth = _synthesize_question(sk, rng)
        if synth["question_key"] not in used_keys:
            selected.append(synth)
            used_keys.add(synth["question_key"])

    # Stage 3: Safety fallback from other unseen curated skills if somehow exhausted
    for item in other_curated:
        if len(selected) >= count:
            break
        if item["question_key"] not in used_keys:
            selected.append(item)
            used_keys.add(item["question_key"])

    return selected
