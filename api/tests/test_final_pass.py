"""The last audit round (2026-12-13): one test or more for each server-side finding."""

import asyncio
import random
import secrets
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.models import AuthSession, Conference, Registration
from app.models.common import utcnow
from app.repositories import conferences as conference_repo
from app.repositories import system as system_repo
from app.services import jobs
from tests.conftest import OUTBOX, Api, sign_in_organizer, unique_email
from tests.test_conferences import DUPLICATE, UPDATE, UPSERT_SESSION, conf_input, create, create_published, day
from tests.test_registrations import CONFIRM, confirmed, register

REFRESH = "mutation { refresh { __typename ... on UserError { code } } }"
VERIFY = """mutation($email: String!, $code: String!) { verifyEmail(email: $email, code: $code) {
  __typename ... on UserError { code } } }"""


@asynccontextmanager
async def client() -> AsyncIterator[Api]:
    """Another visitor, with an address of their own (so rate limits do not hide what is being tested)."""
    ip = f"10.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"
    async with AsyncClient(transport=ASGITransport(app=app, client=(ip, 50002)), base_url="http://test") as http:
        yield Api(http)


async def doc_of(conference_id: str) -> Conference:
    doc = await conference_repo.by_id(conference_id)
    assert doc is not None
    return doc


async def edit(api: Api, conference_id: str, **changes: Any) -> dict[str, Any]:
    return (await api.gql(UPDATE, {"id": conference_id, "input": conf_input(**changes)}))["data"]["updateConference"]  # type: ignore[no-any-return]


# ── A published conference keeps its capacity and place ──────────────────────────────────────────────


async def test_published_conference_cannot_lose_capacity_or_place(api: Api) -> None:
    await sign_in_organizer(api)
    conf = await create_published(api)

    res = await edit(api, conf["id"], capacity=None)
    assert (res["code"], res["field"]) == ("NOT_PUBLISHABLE", "capacity")
    res = await edit(api, conf["id"], capacity=100, city=None)
    assert (res["code"], res["field"]) == ("NOT_PUBLISHABLE", "city")
    # An online link is a place too.
    res = await edit(api, conf["id"], capacity=100, city=None, onlineUrl="https://example.com/live")
    assert res["__typename"] == "Conference"


async def test_published_conference_without_capacity_can_still_be_edited(api: Api) -> None:
    """Older data has published conferences with no limit: editing something else must not lock them."""
    await sign_in_organizer(api)
    conf = await create_published(api)
    await Conference.find_one({"_id": (await doc_of(conf["id"])).id}).update({"$set": {"capacity": None}})

    res = await edit(api, conf["id"], capacity=None, title={"en": "Renamed"})
    assert res["__typename"] == "Conference"


# ── Moving a conference takes its agenda along ───────────────────────────────────────────────────────


async def add_session(api: Api, conference_id: str, offset: int) -> None:
    body = {"title": {"en": "Opening"}, "startsAt": day(offset, 10), "endsAt": day(offset, 11)}
    res = (await api.gql(UPSERT_SESSION, {"c": conference_id, "input": body}))["data"]["upsertSession"]
    assert res["__typename"] == "AgendaSession", res


def local(at: datetime) -> str:
    return (at + timedelta(hours=5, minutes=30)).strftime("%Y-%m-%dT%H:%M")


async def test_moving_a_conference_moves_its_sessions(api: Api) -> None:
    await sign_in_organizer(api)
    conf = await create(api)  # days 40 and 41
    await add_session(api, conf["id"], 41)

    res = await edit(api, conf["id"], startsAt=day(70, 9), endsAt=day(71, 17))
    assert res["__typename"] == "Conference", res
    session = (await doc_of(conf["id"])).sessions[0]
    assert local(session.starts_at) == day(71, 10)[:16]  # second day, same time of day
    assert session.day.isoformat() == day(71)[:10]


async def test_adding_a_day_at_the_front_leaves_sessions_where_they_are(api: Api) -> None:
    await sign_in_organizer(api)
    conf = await create(api)
    await add_session(api, conf["id"], 40)

    res = await edit(api, conf["id"], startsAt=day(39, 9), endsAt=day(41, 17))
    assert res["__typename"] == "Conference", res
    assert local((await doc_of(conf["id"])).sessions[0].starts_at) == day(40, 10)[:16]


async def test_shortening_that_would_drop_a_session_is_still_refused(api: Api) -> None:
    await sign_in_organizer(api)
    conf = await create(api)
    await add_session(api, conf["id"], 41)

    res = await edit(api, conf["id"], startsAt=day(40, 9), endsAt=day(40, 17))
    assert (res["code"], res["field"]) == ("VALIDATION", "startsAt")


async def test_copy_of_a_past_conference_can_be_given_new_dates(api: Api) -> None:
    await sign_in_organizer(api)
    conf = await create(api)
    await add_session(api, conf["id"], 40)
    doc = await doc_of(conf["id"])
    back = timedelta(days=100)
    doc.starts_at -= back
    doc.ends_at -= back
    for entry in doc.days:
        entry.date -= back
    for session in doc.sessions:
        session.day -= back
        session.starts_at -= back
        session.ends_at -= back
    await conference_repo.save(doc)
    copy = (await api.gql(DUPLICATE, {"id": conf["id"]}))["data"]["duplicateConference"]

    res = await edit(api, copy["id"], startsAt=day(50, 9), endsAt=day(51, 17))
    assert res["__typename"] == "Conference", res
    assert local((await doc_of(copy["id"])).sessions[0].starts_at) == day(50, 10)[:16]


# ── Two tabs refreshing at once ──────────────────────────────────────────────────────────────────────


async def test_two_refreshes_at_once_both_stay_signed_in(api: Api) -> None:
    await sign_in_organizer(api)
    token = api.http.cookies["cm_refresh"]
    async with client() as other_tab:
        other_tab.http.cookies.set("cm_refresh", token)
        await other_tab.http.get("/auth/csrf")
        answers = await asyncio.gather(api.gql(REFRESH), other_tab.gql(REFRESH))
    assert [a["data"]["refresh"]["__typename"] for a in answers] == ["SignedIn", "SignedIn"]
    assert (await api.gql("{ me { __typename } }"))["data"]["me"] is not None


async def test_the_old_token_just_after_a_rotation_gives_access_but_no_new_refresh_token(api: Api) -> None:
    await sign_in_organizer(api)
    old = api.http.cookies["cm_refresh"]
    await api.gql(REFRESH)
    async with client() as late_tab:
        late_tab.http.cookies.set("cm_refresh", old)
        await late_tab.http.get("/auth/csrf")
        res = (await late_tab.gql(REFRESH))["data"]["refresh"]
        assert res == {"__typename": "SignedIn"}
        assert late_tab.http.cookies.get("cm_access")
        assert late_tab.http.cookies["cm_refresh"] == old
    assert (await api.gql(REFRESH))["data"]["refresh"]["__typename"] == "SignedIn"


async def test_the_old_token_later_still_ends_the_session(api: Api) -> None:
    await sign_in_organizer(api)
    old = api.http.cookies["cm_refresh"]
    await api.gql(REFRESH)
    a_while_ago = datetime.now(UTC) - timedelta(minutes=2)
    await AuthSession.find({"revoked_at": None}).update({"$set": {"rotated_at": a_while_ago}})
    api.http.cookies.delete("cm_refresh")
    api.http.cookies.set("cm_refresh", old)
    assert (await api.gql(REFRESH))["data"]["refresh"] == {"__typename": "UserError", "code": "SESSION_REUSED"}


# ── Internal errors stay internal ────────────────────────────────────────────────────────────────────


async def test_internal_error_text_never_reaches_the_client(api: Api, monkeypatch: pytest.MonkeyPatch) -> None:
    async def broken(*args: object, **kwargs: object) -> None:
        raise RuntimeError("secret internal detail")

    monkeypatch.setattr(conference_repo, "happening_at", broken)
    res = await api.gql("{ happeningNow { id } }")
    assert "secret internal detail" not in str(res)
    assert res["errors"][0]["message"] == "Something went wrong on our side. Try again."


async def test_mistakes_in_a_request_are_still_explained(api: Api) -> None:
    res = await api.gql("{ nothingLikeThis }")
    assert "nothingLikeThis" in res["errors"][0]["message"]
    res = await api.gql("mutation { logout { ok } }", csrf=False)
    assert "CSRF" in res["errors"][0]["message"]


# ── Parallel wrong codes ─────────────────────────────────────────────────────────────────────────────


async def flood(send: Callable[[Api], Awaitable[str]], times: int = 30) -> list[str]:
    async def one() -> str:
        async with client() as visitor:
            await visitor.http.get("/auth/csrf")
            return await send(visitor)

    return list(await asyncio.gather(*(one() for _ in range(times))))


async def test_parallel_wrong_sign_up_codes_get_five_checks_only(api: Api) -> None:
    email = unique_email("flood")
    password = "Aa1-" + secrets.token_hex(12)  # made up for this run, never written down
    data = {"firstName": "Asha", "lastName": "Perera", "email": email, "password": password}
    await api.gql("mutation($input: RegisterInput!) { register(input: $input) { __typename } }", {"input": data})
    right = str(OUTBOX.last_to(email, "verify_code").params["code"])
    wrong = f"{(int(right) + 1) % 1_000_000:06d}"

    async def send(visitor: Api) -> str:
        res = await visitor.gql(VERIFY, {"email": email, "code": wrong})
        return str(res["data"]["verifyEmail"]["code"])

    answers = await flood(send)
    assert answers.count("CODE_INVALID") == 4 and answers.count("CODE_LOCKED") == 26, answers


async def test_parallel_wrong_ticket_codes_get_five_checks_only(api: Api, other_api: Api) -> None:
    await sign_in_organizer(api)
    conf = await create_published(api)
    email = unique_email("flood")
    ticket = (await register(other_api, conf["slug"], email))["ticketCode"]
    right = str(OUTBOX.last_to(email).params["code"])
    wrong = f"{(int(right) + 1) % 1_000_000:06d}"

    async def send(visitor: Api) -> str:
        res = await visitor.gql(CONFIRM, {"t": ticket, "c": wrong})
        return str(res["data"]["confirmRegistration"]["code"])

    answers = await flood(send)
    assert answers.count("CODE_INVALID") == 4 and answers.count("CODE_LOCKED") == 26, answers


# ── Hidden conferences send nothing ──────────────────────────────────────────────────────────────────


async def test_hidden_conferences_send_no_start_or_feedback_emails(api: Api, other_api: Api) -> None:
    await sign_in_organizer(api)
    conf = await create_published(api, startsAt=day(6, 9), endsAt=day(6, 17))
    seated = unique_email("hidden")
    await confirmed(other_api, conf["slug"], seated)
    doc = await doc_of(conf["id"])
    await Conference.find_one({"_id": doc.id}).update({"$set": {"hidden": True}})
    await Registration.find({"conference_id": doc.id}).update({"$set": {"checked_in_at": doc.starts_at}})
    before = len([m for m in OUTBOX.outbox if m.to == seated])

    await jobs.send_start_alerts(doc.starts_at - timedelta(minutes=30))
    await jobs.send_start_alerts(doc.starts_at + timedelta(minutes=2))
    await jobs.send_feedback_requests(doc.ends_at + timedelta(days=1))
    assert [m.kind for m in OUTBOX.outbox if m.to == seated][before:] == []


# ── Analytics ────────────────────────────────────────────────────────────────────────────────────────


async def test_the_last_30_days_include_the_quiet_ones(api: Api, other_api: Api) -> None:
    await sign_in_organizer(api)
    conf = await create_published(api)
    await confirmed(other_api, conf["slug"])
    overview = "{ analyticsOverview(days: 30) { ... on AnalyticsOverview { byDay { day registered } } } }"
    days = (await api.gql(overview))["data"]["analyticsOverview"]["byDay"]
    assert len(days) == 30
    assert sum(d["registered"] for d in days) == 1 and days[-1]["registered"] == 1


# W4: the System card counted "server errors" that were visitors hanging up.
async def test_a_visitor_who_hangs_up_mid_request_is_not_a_server_error() -> None:
    before = (await system_repo.requests_in_hour(utcnow()))[1]
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/graphql",
        "raw_path": b"/graphql",
        "query_string": b"",
        "headers": [(b"content-type", b"application/json"), (b"content-length", b"500")],
        "client": ("127.0.0.1", 1234),
        "server": ("127.0.0.1", 8101),
    }

    async def receive() -> dict[str, Any]:
        return {"type": "http.disconnect"}

    async def send(_: Any) -> None:
        return None

    await app(scope, receive, send)
    assert (await system_repo.requests_in_hour(utcnow()))[1] == before
