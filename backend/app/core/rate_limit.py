import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status

from app.core.config import get_settings


class SlidingWindowRateLimiter:
    """Rate limiter supporting Redis when available or an in-memory sliding window fallback."""

    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._redis = None
        self._redis_checked = False

    def _get_redis(self):
        settings = get_settings()
        if settings.USE_IN_MEMORY_BROKER:
            return None
        if not self._redis_checked:
            self._redis_checked = True
            try:
                import redis

                client = redis.from_url(settings.REDIS_URL, socket_connect_timeout=1)
                client.ping()
                self._redis = client
            except Exception:
                self._redis = None
        return self._redis

    def reset(self) -> None:
        self._buckets.clear()

    def check(self, key: str, limit: int, window_seconds: int = 60) -> tuple[bool, int]:
        settings = get_settings()
        if not settings.RATE_LIMIT_ENABLED:
            return True, limit

        redis_client = self._get_redis()
        if redis_client is not None:
            try:
                pipe = redis_client.pipeline()
                now = time.time()
                window_start = now - window_seconds
                pipe.zremrangebyscore(key, 0, window_start)
                pipe.zadd(key, {f"{now}": now})
                pipe.zcard(key)
                pipe.expire(key, window_seconds + 5)
                _, _, count, _ = pipe.execute()
                remaining = max(0, limit - int(count))
                return int(count) <= limit, remaining
            except Exception:
                pass

        now = time.time()
        bucket = self._buckets[key]
        cutoff = now - window_seconds
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit:
            return False, 0
        bucket.append(now)
        return True, max(0, limit - len(bucket))


rate_limiter = SlidingWindowRateLimiter()


def enforce_rate_limit(request: Request, scope: str, limit: int) -> None:
    client_ip = request.client.host if request.client else "unknown"
    key = f"ratelimit:{scope}:{client_ip}"
    allowed, _ = rate_limiter.check(key=key, limit=limit, window_seconds=60)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "code": "RATE_LIMIT_EXCEEDED",
                "message": "Too many requests. Please wait a minute and try again.",
            },
        )
