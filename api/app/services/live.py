"""Live check-in numbers for the conference's owner (check-in desk, attendees page): the current counts first,
then one event per check-in or undo, with a heartbeat while nothing happens."""

from collections.abc import AsyncGenerator
from contextlib import aclosing
from typing import Any

from app.repositories import live
from app.services.auth import Viewer
from app.services.registrations import owned_conference

HEARTBEAT_SECONDS = 20.0


async def snapshot(viewer: Viewer | None, conference_id: str) -> dict[str, Any]:
    """The opening event: who the stream is for and the numbers right now. Raises for anyone but the owner."""
    conference = await owned_conference(viewer, conference_id)
    counters = conference.counters
    return {
        "type": "snapshot",
        "checkedIn": counters.checked_in,
        "confirmed": counters.confirmed,
        "registered": counters.registered,
    }


async def start() -> None:
    """Opens the process's one live-update subscription (the API calls this at startup)."""
    await live.start()


async def stop() -> None:
    await live.stop()


async def events(conference_id: str, heartbeat: float = HEARTBEAT_SECONDS) -> AsyncGenerator[dict[str, Any]]:
    """Every published event for the conference, and {"type": "ping"} after `heartbeat` quiet seconds."""
    # aclosing: closing this stream unregisters its listener at once, not whenever it is garbage collected.
    async with aclosing(live.listen(conference_id, heartbeat)) as published:
        async for event in published:
            yield event if event is not None else {"type": "ping"}
