"""
Lightweight thread-safe in-memory TTL cache for read-heavy endpoints.
Dramatically cuts cross-region Supabase latency (3-6s -> <5ms on cache hits)
with zero extra infrastructure.
"""

import threading
import time
from typing import Any, Callable, Dict, Optional, Tuple


class TTLCache:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._store: Dict[str, Tuple[float, Any]] = {}

    def get(self, key: str) -> Tuple[bool, Any]:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None:
                return False, None
            expires_at, value = entry
            if now >= expires_at:
                del self._store[key]
                return False, None
            return True, value

    def set(self, key: str, value: Any, ttl_seconds: float = 15.0) -> None:
        with self._lock:
            self._store[key] = (time.monotonic() + ttl_seconds, value)

    def invalidate(self, prefix: Optional[str] = None) -> None:
        with self._lock:
            if prefix is None:
                self._store.clear()
            else:
                for k in [k for k in self._store if k.startswith(prefix)]:
                    del self._store[k]

    def get_or_compute(self, key: str, ttl_seconds: float, fn: Callable[[], Any]) -> Any:
        hit, val = self.get(key)
        if hit:
            return val
        computed = fn()
        self.set(key, computed, ttl_seconds=ttl_seconds)
        return computed


app_cache = TTLCache()
