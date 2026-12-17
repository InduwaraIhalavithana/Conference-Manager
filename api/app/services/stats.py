"""Public platform numbers (home page). Cached in Redis for a minute so busy home pages stay cheap."""

from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta

from app.repositories import stats
from app.services import cache

CACHE_SECONDS = 60


@dataclass(frozen=True)
class PlatformStats:
    upcoming_conferences: int
    held_conferences: int
    registered_attendees: int
    checked_in: int
    speakers: int
    sessions: int
    organizers: int
    registrations_this_week: int


async def platform_stats() -> PlatformStats:
    return PlatformStats(**await cache.remember("platform_stats", CACHE_SECONDS, _compute))


async def _compute() -> dict[str, int]:
    now = datetime.now(UTC)
    numbers = await stats.conference_numbers(now)
    result = PlatformStats(
        upcoming_conferences=numbers["upcoming"],
        held_conferences=numbers["held"],
        registered_attendees=numbers["registered"],
        checked_in=numbers["checked_in"],
        speakers=numbers["speakers"],
        sessions=numbers["sessions"],
        organizers=await stats.verified_organizers(),
        registrations_this_week=await stats.registrations_since(now - timedelta(days=7)),
    )
    return asdict(result)


async def upcoming_categories() -> list[tuple[str, int]]:
    return await stats.upcoming_by("category", datetime.now(UTC), limit=7)


async def upcoming_cities(limit: int = 12) -> list[tuple[str, int]]:
    return await stats.upcoming_by("venue.city", datetime.now(UTC), limit=max(1, min(limit, 50)))
