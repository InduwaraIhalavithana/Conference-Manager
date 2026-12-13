"""Live updates over Redis pub/sub (Observer pattern): check-ins are published per conference, and every open
check-in desk or dashboard for that conference listens.

The whole process shares ONE Redis subscription and hands each event to the open streams in memory, so any number
of open pages costs a single connection from the pool. (One subscription per stream used up the pool, and then
sign-in and every rate limit stopped working.)"""

import asyncio
import json
from collections.abc import AsyncGenerator
from contextlib import suppress
from typing import Any, Literal

from beanie import PydanticObjectId
from redis.asyncio.client import PubSub

from app.core.logging import get_logger
from app.db import redis

# "conference": check-in numbers for the owner; "qa": a "questions changed" signal anyone may hear (no content).
Topic = Literal["conference", "qa"]


def _channel(conference_id: PydanticObjectId | str, topic: Topic) -> str:
    return redis.key("live", topic, str(conference_id))


async def publish(conference_id: PydanticObjectId | str, event: dict[str, Any], topic: Topic = "conference") -> None:
    await redis.client().publish(_channel(conference_id, topic), json.dumps(event, default=str))


# A stream that stops reading loses its oldest events: the newest carries the current numbers anyway.
_BACKLOG = 100
_RETRY_SECONDS = 1.0
# None tells a stream to end; the browser then opens a new one.
_Queue = asyncio.Queue[str | None]
_listeners: dict[str, set[_Queue]] = {}
_reader: asyncio.Task[None] | None = None
_log = get_logger("live")


def _deliver(queue: _Queue, data: str | None) -> None:
    if queue.full():
        queue.get_nowait()
    queue.put_nowait(data)


def _end_all() -> None:
    for queues in _listeners.values():
        for queue in queues:
            _deliver(queue, None)


async def _subscribe() -> PubSub:
    """One subscription to every live channel, returned once Redis has confirmed it."""
    pubsub = redis.client().pubsub()
    await pubsub.psubscribe(redis.key("live", "*"))
    while (message := await pubsub.get_message(timeout=5)) is None or message["type"] != "psubscribe":
        pass
    return pubsub


async def _read(pubsub: PubSub | None) -> None:
    try:
        while True:
            try:
                pubsub = pubsub or await _subscribe()
                message = await pubsub.get_message(timeout=1.0)
                if message is not None and message["type"] == "pmessage":
                    for queue in _listeners.get(message["channel"], ()):
                        _deliver(queue, message["data"])
            except Exception:
                _log.warning("live subscription lost", exc_info=True)
                # Events may have been missed: end the streams so every page reconnects and reads afresh.
                _end_all()
                if pubsub is not None:
                    with suppress(Exception):
                        await pubsub.aclose()
                    pubsub = None
                await asyncio.sleep(_RETRY_SECONDS)
    finally:
        if pubsub is not None:
            with suppress(Exception):
                await pubsub.aclose()


async def start() -> None:
    """Subscribes and starts handing events to streams. Call once Redis is connected."""
    global _reader
    _reader = asyncio.create_task(_read(await _subscribe()))


async def stop() -> None:
    global _reader
    _end_all()
    if _reader is not None:
        _reader.cancel()
        with suppress(asyncio.CancelledError):
            await _reader
        _reader = None


async def listen(
    conference_id: PydanticObjectId | str, quiet_seconds: float, topic: Topic = "conference"
) -> AsyncGenerator[dict[str, Any] | None]:
    """Yields each published event, or None after `quiet_seconds` without one (time for a heartbeat)."""
    channel = _channel(conference_id, topic)
    queue: _Queue = asyncio.Queue(_BACKLOG)
    _listeners.setdefault(channel, set()).add(queue)
    try:
        while True:
            try:
                data = await asyncio.wait_for(queue.get(), quiet_seconds)
            except TimeoutError:
                yield None
                continue
            if data is None:
                return
            yield json.loads(data)
    finally:
        _listeners[channel].discard(queue)
        if not _listeners[channel]:
            del _listeners[channel]
