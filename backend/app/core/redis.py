import time
import redis
from app.core.config import settings

# Lazy initialize the Redis client pool with decode_responses and very short timeouts
redis_client = redis.from_url(
    settings.REDIS_URL,
    decode_responses=True,
    socket_connect_timeout=0.15,
    socket_timeout=0.15,
)

# Circuit breaker so offline Redis never stalls every HTTP request
_REDIS_OFFLINE_COOLDOWN_SECONDS = 30.0
_redis_offline_until = 0.0


def mark_redis_offline() -> None:
    global _redis_offline_until
    _redis_offline_until = time.monotonic() + _REDIS_OFFLINE_COOLDOWN_SECONDS


def is_redis_offline() -> bool:
    return time.monotonic() < _redis_offline_until


def get_redis():
    if is_redis_offline():
        raise redis.ConnectionError("Redis offline (circuit breaker open)")
    return redis_client
