"""
Thread-safe, per-tenant normalized-query LRU/TTL cache for high-concurrency Q&A.

Strictly isolates cache entries by `(tenant_id, role, normalized_question)` and
never caches personal/private or mutation-sensitive intents so one user or
college can never receive another's data.
"""
import re
import threading
import time
from collections import OrderedDict
from typing import Any, Dict, Optional, Tuple

_CACHEABLE_INTENTS = frozenset({
    "policy_qa",
    "company_list",
    "campus_schedule",
    "course_list",
    "course_advisor",
    "faculty_directory",
    "help",
})


def normalize_query(text: str) -> str:
    return re.sub(r"[^a-z0-9\s]", " ", (text or "").lower()).strip()


def _collapse_ws(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


class TenantSemanticCache:
    def __init__(self, max_entries: int = 2048, default_ttl: float = 120.0):
        self._lock = threading.Lock()
        self._store: OrderedDict[str, Tuple[float, Dict[str, Any]]] = OrderedDict()
        self._max_entries = max_entries
        self._default_ttl = default_ttl
        self.hits = 0
        self.misses = 0

    def _make_key(self, tenant_id: str, role: str, question: str) -> str:
        norm = _collapse_ws(normalize_query(question))
        return f"{tenant_id or 'amypo-default'}:{role or 'student'}:{norm}"

    def get(self, tenant_id: str, role: str, question: str) -> Optional[Dict[str, Any]]:
        key = self._make_key(tenant_id, role, question)
        now = time.monotonic()
        with self._lock:
            item = self._store.get(key)
            if not item:
                self.misses += 1
                return None
            exp, payload = item
            if exp < now:
                self._store.pop(key, None)
                self.misses += 1
                return None
            self._store.move_to_end(key)
            self.hits += 1
            return {**payload, "cache_hit": True}

    def set(
        self,
        tenant_id: str,
        role: str,
        question: str,
        payload: Dict[str, Any],
        ttl_seconds: Optional[float] = None,
    ) -> None:
        intent = str(payload.get("intent") or "")
        if intent not in _CACHEABLE_INTENTS or payload.get("decision") == "block":
            return
        key = self._make_key(tenant_id, role, question)
        exp = time.monotonic() + (ttl_seconds if ttl_seconds is not None else self._default_ttl)
        with self._lock:
            self._store[key] = (exp, dict(payload))
            self._store.move_to_end(key)
            while len(self._store) > self._max_entries:
                self._store.popitem(last=False)

    def invalidate_tenant(self, tenant_id: Optional[str] = None) -> int:
        with self._lock:
            if not tenant_id:
                n = len(self._store)
                self._store.clear()
                return n
            prefix = f"{tenant_id}:"
            keys = [k for k in self._store if k.startswith(prefix)]
            for k in keys:
                self._store.pop(k, None)
            return len(keys)

    @property
    def stats(self) -> Dict[str, Any]:
        with self._lock:
            total = self.hits + self.misses
            return {
                "entries": len(self._store),
                "max_entries": self._max_entries,
                "hits": self.hits,
                "misses": self.misses,
                "hit_rate_pct": round((self.hits / total) * 100.0, 1) if total else 0.0,
            }


qa_semantic_cache = TenantSemanticCache()
