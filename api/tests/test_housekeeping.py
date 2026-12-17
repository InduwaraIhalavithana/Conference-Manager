"""Phase 6 housekeeping: quiet logs for client mistakes, one id parser, index migration, the e2e account script."""

import asyncio
import logging
import os
import sys
import uuid
from typing import Any

import pytest
from beanie import PydanticObjectId
from pymongo import AsyncMongoClient

from app.core.settings import get_settings

from .conftest import Api

CONFERENCES = "query($f: ConferenceFilter) { conferences(filter: $f) { __typename } }"


BIG_NUMBER = "query($n: Int) { conferences(first: $n) { __typename } }"


async def _error_records(
    api: Api, caplog: pytest.LogCaptureFixture, query: str, variables: dict[str, Any]
) -> list[logging.LogRecord]:
    caplog.clear()
    with caplog.at_level(logging.DEBUG):
        body = await api.gql(query, variables)
    assert body.get("errors"), "the request was expected to be refused"
    return [r for r in caplog.records if r.levelno >= logging.WARNING]


@pytest.mark.parametrize(
    ("query", "variables"),
    [
        (CONFERENCES, {"f": {"category": "NOT_A_CATEGORY"}}),  # a bad enum value
        (BIG_NUMBER, {"n": 2**40}),  # a number too large for GraphQL's Int
        ("query { conferences { nothing } }", {}),  # a field that does not exist
    ],
)
async def test_client_mistakes_are_one_warning_line_without_a_traceback(
    api: Api, caplog: pytest.LogCaptureFixture, query: str, variables: dict[str, Any]
) -> None:
    records = await _error_records(api, caplog, query, variables)
    assert records, "a refused request is still logged, once"
    assert all(r.levelno == logging.WARNING for r in records)
    assert all(r.exc_info is None for r in records)


async def test_a_real_server_error_still_logs_its_traceback(
    api: Api, caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import conferences as service

    async def boom(**_: object) -> None:
        raise RuntimeError("database fell over")

    monkeypatch.setattr(service, "browse", boom)
    caplog.clear()
    with caplog.at_level(logging.DEBUG):
        body = await api.gql(CONFERENCES, {"f": {}})
    assert body["errors"][0]["message"].startswith("Something went wrong")
    errors = [r for r in caplog.records if r.levelno >= logging.ERROR]
    assert errors and errors[0].exc_info is not None


def test_one_helper_parses_ids() -> None:
    from app.core.ids import parse_object_id

    oid = PydanticObjectId()
    assert parse_object_id(str(oid)) == oid
    assert parse_object_id(oid) == oid
    for bad in ["", "not-an-id", "1" * 25, None, 5, "\x00"]:
        assert parse_object_id(bad) is None


async def test_revoking_other_sessions_ignores_a_garbage_keep_id() -> None:
    from app.repositories import sessions

    # A bad "keep" id used to raise InvalidId; nothing matches, so nothing is revoked, and nothing crashes.
    assert await sessions.revoke_all("organizer", PydanticObjectId(), "test", keep="garbage") == 0


# --- index migration (C2-M7) ---------------------------------------------------------------------------------


class Ran:
    def __init__(self, returncode: int, stdout: str, stderr: str) -> None:
        self.returncode, self.stdout, self.stderr = returncode, stdout, stderr


async def _run_python(*args: str, db: str, extra_env: dict[str, str] | None = None) -> Ran:
    """Run python with the arguments against the throw-away database `db` (a separate process, so the models of the
    running test session stay bound to their own database)."""
    env = {**os.environ, "MONGO_DB": db, "REDIS_PREFIX": db, **(extra_env or {})}
    proc = await asyncio.create_subprocess_exec(
        sys.executable, *args, env=env, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
    )
    out, err = await asyncio.wait_for(proc.communicate(), timeout=120)
    return Ran(proc.returncode or 0, out.decode(), err.decode())


async def _database_with_changed_index() -> tuple[AsyncMongoClient[dict[str, Any]], str]:
    """A throw-away database whose text index has other weights than the models declare (what C2-M7 is about)."""
    settings = get_settings()
    db = f"cm_test_idx_{uuid.uuid4().hex[:8]}"
    mongo: AsyncMongoClient[dict[str, Any]] = AsyncMongoClient(settings.mongo_url)
    await mongo[db]["conferences"].create_index(
        [("title.en", "text"), ("title.si", "text")],
        name="conference_text",
        default_language="none",
        weights={"title.en": 1, "title.si": 1},
    )
    # An index no model declares: a repair must leave it alone (and so the index MongoDB keeps on time-series).
    await mongo[db]["conferences"].create_index([("venue.city", 1)], name="added_by_hand")
    return mongo, db


async def test_start_up_repairs_an_index_whose_definition_changed() -> None:
    mongo, db = await _database_with_changed_index()
    try:
        start = "import asyncio; from app.db import mongo; asyncio.run(mongo.connect(mongo_url, db))"
        code = f"from app.core.settings import get_settings as g; s = g(); mongo_url, db = s.mongo_url, s.mongo_db; {start}"
        result = await _run_python("-c", code, db=db)
        assert result.returncode == 0, result.stderr[-800:]
        info = await mongo[db]["conferences"].index_information()
        assert info["conference_text"]["weights"]["tags"] == 5  # the declared definition, not the old one
        assert "added_by_hand" in info  # only the conflicting index was replaced
        assert "meta_1_at_1" in await mongo[db]["checkin_events"].index_information()  # MongoDB's own, never dropped
    finally:
        await mongo.drop_database(db)
        await mongo.close()


async def test_migrate_script_names_the_database_and_is_quiet_when_nothing_changed() -> None:
    mongo, db = await _database_with_changed_index()
    try:
        first = await _run_python("-m", "scripts.migrate_indexes", db=db)
        assert first.returncode == 0, first.stderr[-800:]
        assert f"Database: {db}" in first.stdout
        assert "conferences: replaced conference_text" in first.stdout
        assert "dropped" not in first.stdout
        assert "added_by_hand" in await mongo[db]["conferences"].index_information()
        second = await _run_python("-m", "scripts.migrate_indexes", db=db)
        assert second.returncode == 0, second.stderr[-800:]
        assert "Nothing to change" in second.stdout
    finally:
        await mongo.drop_database(db)
        await mongo.close()


# --- scripts/e2e_account.py (Low 11) -------------------------------------------------------------------------


async def test_e2e_account_script_accepts_a_second_admin_address() -> None:
    db = f"cm_test_e2e_{uuid.uuid4().hex[:8]}"
    settings = get_settings()
    # The throw-away values of .github/workflows/ci.yml: they exist only in a throw-away database.
    accounts = {
        "E2E_ORGANIZER_EMAIL": "e2e.organizer@example.com",
        "E2E_ORGANIZER_PASSWORD": "ci-only-e2e-organizer-pass",  # allow-secret: CI throw-away value
        "E2E_ADMIN_PASSWORD": "ci-only-e2e-admin-pass",  # allow-secret: CI throw-away value
    }
    mongo: AsyncMongoClient[dict[str, Any]] = AsyncMongoClient(settings.mongo_url)
    try:
        for admin in ("e2e.admin@example.com", "second.admin@example.com", "e2e.admin@example.com"):
            run = await _run_python(
                "-m", "scripts.e2e_account", db=db, extra_env={**accounts, "E2E_ADMIN_EMAIL": admin}
            )
            assert run.returncode == 0, f"{admin}: {run.stderr[-500:]}"
            assert f"Database: {db}" in run.stdout
        names = sorted([a["username"] async for a in mongo[db]["admins"].find()])
        assert names == ["e2e-admin", "second-admin"]  # the same address twice is still one account
    finally:
        await mongo.drop_database(db)
        await mongo.close()


async def test_two_processes_starting_together_both_repair_the_index_and_start() -> None:
    """start-services.bat starts the API and the worker at once: both meet the conflict, only one drop can win."""
    mongo, db = await _database_with_changed_index()
    try:
        code = (
            "import asyncio; from app.core.settings import get_settings as g; from app.db import mongo; s = g()\n"
            "async def main():\n"
            "    r = await asyncio.gather(*[mongo.connect(s.mongo_url, s.mongo_db) for _ in range(2)], return_exceptions=True)\n"
            "    print('RESULTS', [type(x).__name__ for x in r])\n"
            "asyncio.run(main())"
        )
        result = await _run_python("-c", code, db=db)
        assert result.returncode == 0, result.stderr[-800:]
        assert "RESULTS [" in result.stdout
        assert "Error" not in result.stdout and "Failure" not in result.stdout, result.stdout
        info = await mongo[db]["conferences"].index_information()
        assert info["conference_text"]["weights"]["tags"] == 5
    finally:
        await mongo.drop_database(db)
        await mongo.close()


async def test_an_index_with_the_same_keys_under_another_name_is_replaced_too() -> None:
    settings = get_settings()
    db = f"cm_test_idx_{uuid.uuid4().hex[:8]}"
    mongo: AsyncMongoClient[dict[str, Any]] = AsyncMongoClient(settings.mongo_url)
    try:
        await mongo[db]["conferences"].create_index([("organizer_id", 1), ("starts_at", 1)], name="renamed_by_hand")
        result = await _run_python("-m", "scripts.migrate_indexes", db=db)
        assert result.returncode == 0, result.stderr[-800:]
        names = set((await mongo[db]["conferences"].index_information()).keys())
        assert "organizer_id_1_starts_at_1" in names
        assert "renamed_by_hand" not in names
    finally:
        await mongo.drop_database(db)
        await mongo.close()
