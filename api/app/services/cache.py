"""A short Redis cache for numbers that are expensive to count, with a lock so that when the cache expires only
one request recomputes them and the others wait for its answer (instead of all scanning the same collection)."""

import asyncio
import json
import secrets
from collections.abc import Awaitable, Callable
from typing import Any

from app.db import redis

LOCK_SECONDS = 10  # a crashed holder frees the lock by itself after this long
WAIT_STEP = 0.025

_RELEASE = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end"


async def remember(name: str, ttl: int, compute: Callable[[], Awaitable[dict[str, Any]]]) -> dict[str, Any]:
    """The cached value for `name`, or `compute()` stored for `ttl` seconds. Values must be JSON objects."""
    client = redis.client()
    key = redis.key("cache", name)
    cached = await client.get(key)
    if cached:
        return json.loads(cached)  # type: ignore[no-any-return]
    lock = redis.key("cache", name, "lock")
    token = secrets.token_hex(8)
    if await client.set(lock, token, nx=True, ex=LOCK_SECONDS):
        try:
            return await _fill(key, ttl, compute)
        finally:
            await client.eval(_RELEASE, 1, lock, token)
    # Someone else is recomputing: wait for their answer. If the lock vanishes without one (their request
    # failed), or the wait runs out, do the work here rather than hang or fail.
    for _ in range(int(LOCK_SECONDS / WAIT_STEP)):
        await asyncio.sleep(WAIT_STEP)
        cached = await client.get(key)
        if cached:
            return json.loads(cached)  # type: ignore[no-any-return]
        if not await client.exists(lock):
            break
    return await _fill(key, ttl, compute)


async def _fill(key: str, ttl: int, compute: Callable[[], Awaitable[dict[str, Any]]]) -> dict[str, Any]:
    value = await compute()
    await redis.client().set(key, json.dumps(value), ex=ttl)
    return value


async def forget(name: str) -> None:
    """Drop a cached value, for example after an admin action changed the numbers it holds."""
    await redis.client().delete(redis.key("cache", name))
