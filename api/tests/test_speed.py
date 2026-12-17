"""Speed at scale: the index behind the week count, and the short caches (with a lock) on the two numbers that
used to scan every registration on each call."""

import asyncio
from typing import Any

import pytest

from app.db import redis
from app.models import Registration
from app.repositories import admin as admin_repo
from app.repositories import stats as stats_repo
from app.services import stats as stats_service
from tests.conftest import Api, sign_in_organizer
from tests.test_admin import OVERVIEW, SUSPEND, organizer_id, sign_in_admin


async def clear_caches() -> None:
    for name in ("platform_stats", "admin_overview", "platform_stats:lock", "admin_overview:lock"):
        await redis.client().delete(redis.key("cache", name))


async def test_registrations_have_an_index_for_created_at() -> None:
    indexes = await Registration.get_pymongo_collection().index_information()
    leading = [info["key"][0][0] for info in indexes.values()]
    assert "created_at" in leading


async def test_home_numbers_are_computed_once_for_simultaneous_misses(monkeypatch: pytest.MonkeyPatch) -> None:
    await clear_caches()
    calls = 0
    original = stats_repo.conference_numbers

    async def slow(now: Any) -> dict[str, int]:
        nonlocal calls
        calls += 1
        await asyncio.sleep(0.2)
        return await original(now)

    monkeypatch.setattr(stats_repo, "conference_numbers", slow)
    results = await asyncio.gather(*[stats_service.platform_stats() for _ in range(10)])
    assert calls == 1
    assert all(r == results[0] for r in results)


async def test_the_lock_is_released_when_the_numbers_fail(monkeypatch: pytest.MonkeyPatch) -> None:
    await clear_caches()
    original = stats_repo.conference_numbers

    async def broken(now: Any) -> dict[str, int]:
        raise RuntimeError("database down")

    monkeypatch.setattr(stats_repo, "conference_numbers", broken)
    with pytest.raises(RuntimeError):
        await stats_service.platform_stats()
    monkeypatch.setattr(stats_repo, "conference_numbers", original)
    started = asyncio.get_running_loop().time()
    await stats_service.platform_stats()
    assert asyncio.get_running_loop().time() - started < 1  # not stuck waiting for a lock nobody holds


async def test_admin_overview_is_cached_and_refreshed_by_admin_actions(
    api: Api, other_api: Api, monkeypatch: pytest.MonkeyPatch
) -> None:
    await clear_caches()
    email = await sign_in_organizer(api, "Cached")
    await sign_in_admin(other_api)
    calls = 0
    original = admin_repo.active_registrations

    async def counting() -> int:
        nonlocal calls
        calls += 1
        return await original()

    monkeypatch.setattr(admin_repo, "active_registrations", counting)
    first = (await other_api.gql(OVERVIEW))["data"]["adminOverview"]
    again = (await other_api.gql(OVERVIEW))["data"]["adminOverview"]
    assert calls == 1 and again == first  # the second call came from the cache

    await other_api.gql(SUSPEND, {"id": await organizer_id(email)})  # an admin action drops the cache
    after = (await other_api.gql(OVERVIEW))["data"]["adminOverview"]
    assert after["organizersSuspended"] == first["organizersSuspended"] + 1
    assert calls == 2
