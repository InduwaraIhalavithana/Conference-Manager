"""Fixes made when the project was reopened on 2026-12-22. Every fix has a test that failed without it; the rest
guard the design (the owner still gets in, successes are not counted, version labels match)."""

import json
import tomllib
from datetime import timedelta
from pathlib import Path
from typing import Any

from app.core.errors import DomainError
from app.main import app
from app.models import CheckInEvent, Conference, Notification, Question, Registration, SessionRating
from app.repositories import accounts
from app.services import auth, email, jobs, ratelimit
from tests.conftest import ADMIN_PASSWORD, OUTBOX, Api, sign_in_organizer, unique_email
from tests.test_conferences import CANCEL, CREATE, DELETE, UPDATE, conf_input, day
from tests.test_registrations import CANCEL_REG, CONFIRM, conference, confirmed, counters, register

PASSWORD = "Str0ng-enough-pass"  # allow-secret: throwaway password of the test organizer, same as conftest.py
LOGIN = "mutation($e: String!, $p: String!) { login(email: $e, password: $p) { __typename ... on UserError { code } } }"
ADMIN_LOGIN = "mutation($e: String!, $p: String!) { adminLogin(email: $e, password: $p) { __typename ... on UserError { code } } }"
FORGOT = "mutation($e: String!) { forgotPassword(email: $e) { __typename } }"
CHANGE = "mutation($c: String!, $n: String!) { changePassword(currentPassword: $c, newPassword: $n) { __typename } }"
RESET = "mutation($t: String!, $n: String!) { resetPassword(token: $t, newPassword: $n) { __typename ... on UserError { code } } }"


async def waiter(api: Api, slug: str) -> str:
    """Join a full conference's waitlist and confirm; returns the address."""
    address = unique_email("wait")
    res = await register(api, slug, address)
    code = OUTBOX.last_to(address).params["code"]
    await api.gql(CONFIRM, {"t": res["ticketCode"], "c": code})
    return address


async def update(api: Api, conf_id: str, **extra: Any) -> None:
    res = await api.gql(UPDATE, {"id": conf_id, "input": conf_input(**extra)})
    assert res["data"]["updateConference"]["__typename"] == "Conference", res


def kinds_since(before: int, address: str) -> list[str]:
    return [m.kind for m in OUTBOX.outbox[before:] if m.to == address]


# ── Waitlist ─────────────────────────────────────────────────────────────────────────────────────────


async def test_a_cancelled_conference_promotes_nobody(api: Api) -> None:
    await sign_in_organizer(api)
    conf = await conference(api, capacity=1)
    first = await confirmed(api, conf["slug"])
    address = await waiter(api, conf["slug"])
    await api.gql(CANCEL, {"id": conf["id"]})
    before = len(OUTBOX.outbox)
    await api.gql(CANCEL_REG, {"t": first})
    assert kinds_since(before, address) == []
    assert (await counters(conf["id"]))["waitlisted"] == 1


async def test_an_ended_conference_promotes_nobody_until_it_is_moved_forward(api: Api) -> None:
    await sign_in_organizer(api)
    conf = await conference(api, capacity=1)
    first = await confirmed(api, conf["slug"])
    address = await waiter(api, conf["slug"])
    doc = await Conference.get(conf["id"])
    assert doc is not None
    await doc.set({"starts_at": doc.starts_at - timedelta(days=60), "ends_at": doc.ends_at - timedelta(days=60)})
    before = len(OUTBOX.outbox)
    await api.gql(CANCEL_REG, {"t": first})
    assert kinds_since(before, address) == []
    await update(api, conf["id"], capacity=1)
    assert "promoted" in kinds_since(before, address)


# ── Deleting a conference ────────────────────────────────────────────────────────────────────────────


async def test_deleting_a_conference_removes_cancelled_people(api: Api) -> None:
    await sign_in_organizer(api)
    conf = await conference(api, capacity=5)
    ticket = await confirmed(api, conf["slug"])
    registration = await Registration.find_one({"ticket_code": ticket})
    assert registration is not None and registration.id is not None
    cid = registration.conference_id
    await SessionRating(conference_id=cid, registration_id=registration.id, score=5).insert()
    await Question(
        conference_id=cid, session_id="s", registration_id=registration.id, author_name="N", text="Why?"
    ).insert()
    await CheckInEvent(meta={"conference_id": cid}, registration_id=registration.id).insert()
    await api.gql(CANCEL_REG, {"t": ticket})

    res = await api.gql(DELETE, {"id": conf["id"]})

    assert res["data"]["deleteConference"]["__typename"] != "UserError", res
    assert await Registration.find({"conference_id": cid}).count() == 0
    assert await SessionRating.find({"conference_id": cid}).count() == 0
    assert await Question.find({"conference_id": cid}).count() == 0
    assert await CheckInEvent.find({"meta.conference_id": cid}).count() == 0
    assert await Notification.find({"link": {"$regex": str(cid)}}).count() == 0


# ── Reset links ──────────────────────────────────────────────────────────────────────────────────────


async def test_changing_the_password_ends_older_reset_links(api: Api) -> None:
    address = await sign_in_organizer(api)
    await api.gql(FORGOT, {"e": address})
    token = OUTBOX.last_to(address, "password_reset").params["link"].split("token=")[1]
    await api.gql(CHANGE, {"c": PASSWORD, "n": "Another-strong-pass1"})
    res = await api.gql(RESET, {"t": token, "n": "Attacker-pass-123"})
    assert res["data"]["resetPassword"] == {"__typename": "UserError", "code": "RESET_INVALID"}


# ── Sign-in limit per account ────────────────────────────────────────────────────────────────────────


async def outcome(number: int, address: str, password: str = "wrong-password", *, admin: bool = False) -> str:
    """One sign-in from its own IP address and no remembered browser: the error code, or OK."""
    call = auth.admin_login if admin else auth.login
    try:
        await call(f"10.9.{number // 250}.{number % 250}", None, address, password)
    except DomainError as err:
        return err.code.value.upper()
    return "OK"


async def test_guesses_from_many_addresses_are_limited_per_account(api: Api) -> None:
    address = await sign_in_organizer(api)
    results = [await outcome(i, address) for i in range(25)]
    assert results[:20] == ["INVALID_CREDENTIALS"] * 20 and set(results[20:]) == {"RATE_LIMITED"}
    assert await outcome(99, address, PASSWORD) == "RATE_LIMITED"
    unknown = unique_email("nobody")
    assert [await outcome(100 + i, unknown) for i in range(25)] == results  # reveals nothing about who exists


async def test_the_owners_browser_still_gets_in_while_others_are_refused(api: Api, other_api: Api) -> None:
    address = await sign_in_organizer(api)  # this browser has now signed in once
    for i in range(25):
        await outcome(300 + i, address)
    mine = await api.gql(LOGIN, {"e": address, "p": PASSWORD})
    assert mine["data"]["login"]["__typename"] == "SignedIn"
    # Another account's browser cookie is no help.
    await sign_in_organizer(other_api)
    theirs = await other_api.gql(LOGIN, {"e": address, "p": PASSWORD})
    assert theirs["data"]["login"] == {"__typename": "UserError", "code": "RATE_LIMITED"}


async def test_a_password_reset_lets_the_owner_in_from_a_new_browser(api: Api, other_api: Api) -> None:
    address = await sign_in_organizer(api)
    for i in range(25):
        await outcome(400 + i, address)
    await other_api.gql(FORGOT, {"e": address})
    token = OUTBOX.last_to(address, "password_reset").params["link"].split("token=")[1]
    await other_api.gql(RESET, {"t": token, "n": "Another-strong-pass1"})
    res = await other_api.gql(LOGIN, {"e": address, "p": "Another-strong-pass1"})
    assert res["data"]["login"]["__typename"] == "SignedIn"


async def test_successful_sign_ins_do_not_use_up_the_allowance(api: Api) -> None:
    address = await sign_in_organizer(api)
    assert {await outcome(500 + i, address, PASSWORD) for i in range(25)} == {"OK"}


async def test_the_admin_username_and_email_share_one_allowance(api: Api) -> None:
    admin = await accounts.admin_by_login("admin")
    assert admin is not None
    try:
        for i in range(25):
            await outcome(600 + i, "admin" if i % 2 else "admin@example.com", admin=True)
        assert await outcome(699, "admin", ADMIN_PASSWORD, admin=True) == "RATE_LIMITED"
        assert await outcome(698, "admin@example.com", ADMIN_PASSWORD, admin=True) == "RATE_LIMITED"
    finally:
        # Later tests sign the admin in from a new browser.
        await ratelimit.forget(ratelimit.LOGIN_ACCOUNT, f"admin:{admin.id}")


# ── Changing the date ────────────────────────────────────────────────────────────────────────────────


async def test_moving_a_conference_tells_people_and_reminds_them_again(api: Api) -> None:
    await sign_in_organizer(api)
    conf = await conference(api, capacity=5)
    address = unique_email("att")
    await confirmed(api, conf["slug"], address)
    doc = await Conference.get(conf["id"])
    assert doc is not None
    await jobs.send_due_reminders(doc.starts_at - timedelta(days=1))
    assert kinds_since(0, address).count("reminder") == 1
    await Registration.find({"email": address}).update(
        {"$set": {"soon_sent_at": doc.starts_at, "started_sent_at": doc.starts_at}}
    )

    before = len(OUTBOX.outbox)
    await update(api, conf["id"], capacity=5, title={"en": "A new title"})
    assert kinds_since(before, address) == []  # same dates: nothing to say

    await update(api, conf["id"], capacity=5, startsAt=day(50), endsAt=day(51, 17))
    assert kinds_since(before, address) == ["rescheduled"]
    registration = await Registration.find_one({"email": address})
    assert registration is not None
    assert (registration.reminder_sent_at, registration.soon_sent_at, registration.started_sent_at) == (
        None,
        None,
        None,
    )
    moved = await Conference.get(conf["id"])
    assert moved is not None and moved.reminders_sent_at is None
    await jobs.send_due_reminders(moved.starts_at - timedelta(days=1))
    assert kinds_since(0, address).count("reminder") == 2

    message = OUTBOX.last_to(address, "rescheduled")
    for lang in ("en", "si", "ta"):
        html = email.render(email.EmailMessage(to=message.to, kind=message.kind, lang=lang, params=message.params)).html
        assert "09:00" in html and "17:00" in html and "Asia/Colombo" in html


async def test_a_new_end_time_alone_is_announced_but_keeps_the_reminder(api: Api) -> None:
    await sign_in_organizer(api)
    conf = await conference(api, capacity=5)
    address = unique_email("att")
    await confirmed(api, conf["slug"], address)
    doc = await Conference.get(conf["id"])
    assert doc is not None
    await jobs.send_due_reminders(doc.starts_at - timedelta(days=1))
    before = len(OUTBOX.outbox)
    await update(api, conf["id"], capacity=5, endsAt=day(41, 19))
    assert kinds_since(before, address) == ["rescheduled"]
    registration = await Registration.find_one({"email": address})
    assert registration is not None and registration.reminder_sent_at is not None


# ── Line breaks ──────────────────────────────────────────────────────────────────────────────────────


async def test_titles_are_stored_on_one_line(api: Api) -> None:
    await sign_in_organizer(api)
    res = await api.gql(CREATE, {"input": conf_input(title={"en": "Line one\r\nLine\u2028two", "si": "ක්‍ර\nම"})})
    stored = await Conference.get(res["data"]["createConference"]["id"])
    assert stored is not None
    assert stored.title.en == "Line one Line two"
    assert stored.title.si == "ක්‍ර ම"  # the joiner inside the Sinhala letter stays


def test_a_stored_line_break_cannot_break_an_email() -> None:
    message = email.EmailMessage(
        to="a@example.com", kind="confirm_seat", lang="en",
        params={"code": "123456", "title": "Line one\nLine two", "name": "N", "minutes": 15, "hours": 24},
    )  # fmt: skip
    mime = email.SmtpEmailSender("s@example.com", "x").build(message)
    mime.as_bytes()
    assert mime["Subject"] == "123456 is your code for Line one Line two"


# ── Version labels ───────────────────────────────────────────────────────────────────────────────────


def test_every_version_label_matches() -> None:
    root = Path(__file__).resolve().parents[2]
    api = tomllib.loads((root / "api/pyproject.toml").read_text("utf-8"))["project"]["version"]
    web = json.loads((root / "web/package.json").read_text("utf-8"))["version"]
    lock = json.loads((root / "web/package-lock.json").read_text("utf-8"))["version"]
    assert {api, web, lock, app.version} == {api}
