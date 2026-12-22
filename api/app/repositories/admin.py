"""Queries for the admin area: platform counts, paged lists with search, and removing an organizer's data."""

import re
from datetime import datetime
from typing import Any

from beanie import PydanticObjectId

from app.models import (
    ActivityLog,
    AuthSession,
    CheckInEvent,
    Conference,
    ContactMessage,
    Feedback,
    Notification,
    Organizer,
    PasswordReset,
    Question,
    Registration,
    SessionRating,
)
from app.repositories.unit_of_work import Session


def _search(q: str | None, *fields: str) -> dict[str, Any]:
    """Case-insensitive "contains" over the given fields; the text is escaped, so it can never be a regex."""
    if not q or not q.strip():
        return {}
    pattern = {"$regex": re.escape(q.strip()[:100]), "$options": "i"}
    return {"$or": [{f: pattern} for f in fields]}


# ── Counts ───────────────────────────────────────────────────────────────────────────────────────────


async def organizer_counts() -> dict[str, int]:
    return {
        "active": await Organizer.find({"email_verified_at": {"$ne": None}, "is_suspended": False}).count(),
        "suspended": await Organizer.find({"is_suspended": True}).count(),
        "unverified": await Organizer.find({"email_verified_at": None}).count(),
    }


async def conference_counts(now: datetime) -> dict[str, int]:
    return {
        "upcoming": await Conference.find({"status": "published", "hidden": False, "ends_at": {"$gte": now}}).count(),
        "drafts": await Conference.find({"status": "draft"}).count(),
        "cancelled": await Conference.find({"status": "cancelled"}).count(),
        "hidden": await Conference.find({"hidden": True}).count(),
    }


async def registrations_since(since: datetime) -> int:
    return await Registration.find({"created_at": {"$gte": since}}).count()


async def active_registrations() -> int:
    return await Registration.find({"status": {"$in": ["held", "registered", "waitlisted"]}}).count()


async def open_contacts() -> int:
    return await ContactMessage.find({"status": "open"}).count()


async def open_feedback() -> int:
    return await Feedback.find({"status": "open"}).count()


# ── Organizers ───────────────────────────────────────────────────────────────────────────────────────


def _organizer_filter(q: str | None, status: str) -> dict[str, Any]:
    query = _search(q, "first_name", "last_name", "email", "organization")
    if status == "active":
        query.update({"email_verified_at": {"$ne": None}, "is_suspended": False})
    elif status == "suspended":
        query["is_suspended"] = True
    elif status == "unverified":
        query["email_verified_at"] = None
    return query


async def organizers(q: str | None, status: str, skip: int, limit: int) -> tuple[list[Organizer], int]:
    query = _organizer_filter(q, status)
    items = await Organizer.find(query).sort("-created_at").skip(skip).limit(limit).to_list()
    return items, await Organizer.find(query).count()


async def conference_counts_by_organizer(ids: list[PydanticObjectId]) -> dict[PydanticObjectId, int]:
    cursor = await Conference.get_pymongo_collection().aggregate(
        [{"$match": {"organizer_id": {"$in": ids}}}, {"$group": {"_id": "$organizer_id", "n": {"$sum": 1}}}]
    )
    return {row["_id"]: int(row["n"]) for row in await cursor.to_list(None)}


async def set_hidden_for_organizer(organizer_id: PydanticObjectId, hidden: bool) -> int:
    """Hide all of an organizer's visible conferences (suspension), or show again only those it hid (restore)."""
    if hidden:
        query: dict[str, Any] = {"organizer_id": organizer_id, "hidden": False}
        update = {"$set": {"hidden": True, "hidden_reason": "suspended"}}
    else:
        query = {"organizer_id": organizer_id, "hidden": True, "hidden_reason": "suspended"}
        update = {"$set": {"hidden": False, "hidden_reason": None}}
    result = await Conference.get_pymongo_collection().update_many(query, update)
    return int(result.modified_count)


async def delete_organizer_data(organizer_id: PydanticObjectId, session: Session) -> dict[str, int]:
    """Everything stored for one organizer, inside the caller's transaction: their conferences with
    registrations, questions, session ratings, sessions, password resets, notifications and feedback, then the
    account. Check-ins live in a time-series collection, which transactions cannot write to: the caller removes
    them with `delete_checkins` after the commit. Activity entries stay (audit trail)."""
    ids = {"$in": await conference_ids(organizer_id, session)}
    attendee_rows = await _delete_attendee_rows(ids, session)
    counts = {
        "conferences": await Conference.find({"organizer_id": organizer_id}).delete(session=session),
        "sessions": await AuthSession.find({"subject_type": "organizer", "subject_id": organizer_id}).delete(
            session=session
        ),
        "resets": await PasswordReset.find({"organizer_id": organizer_id}).delete(session=session),
        "notifications": await Notification.find({"recipient.type": "organizer", "recipient.id": organizer_id}).delete(
            session=session
        ),
        "feedback": await Feedback.find({"organizer_id": organizer_id}).delete(session=session),
        "organizer": await Organizer.find({"_id": organizer_id}).delete(session=session),
    }
    return {**attendee_rows, **{k: _deleted(v) for k, v in counts.items()}}


def _deleted(result: object) -> int:
    return int(getattr(result, "deleted_count", 0) or 0)


async def _delete_attendee_rows(conference_ids: object, session: Session) -> dict[str, int]:
    """What attendees left on these conferences (`conference_ids` is an id or an `$in` filter)."""
    query = {"conference_id": conference_ids}
    return {
        "questions": _deleted(await Question.find(query).delete(session=session)),
        "ratings": _deleted(await SessionRating.find(query).delete(session=session)),
        "registrations": _deleted(await Registration.find(query).delete(session=session)),
    }


async def delete_unused_conference(
    conference_id: PydanticObjectId, organizer_id: PydanticObjectId, session: Session
) -> bool:
    """Delete a conference nobody holds a place in, with its cancelled and released registrations, their questions
    and ratings, and the notifications naming them. False, and nothing to commit, if someone has just signed up.
    Check-ins are removed with `delete_checkins` after the commit."""
    result = await Conference.find_one(
        {"_id": conference_id, "counters.registered": 0, "counters.waitlisted": 0}
    ).delete(session=session)
    if not _deleted(result):
        return False
    await _delete_attendee_rows(conference_id, session)
    await Notification.find(
        {
            "recipient.type": "organizer",
            "recipient.id": organizer_id,
            "link": {"$regex": f"^/dashboard/conferences/{conference_id}(/|$)"},
        }
    ).delete(session=session)
    return True


async def conference_ids(organizer_id: PydanticObjectId, session: Session | None = None) -> list[PydanticObjectId]:
    found = await Conference.find({"organizer_id": organizer_id}, session=session).to_list()
    return [c.id for c in found if c.id]


async def delete_checkins(ids: list[PydanticObjectId]) -> int:
    """Check-in events of these conferences (a time-series collection: outside any transaction)."""
    result = await CheckInEvent.find({"meta.conference_id": {"$in": ids}}).delete()
    return int(getattr(result, "deleted_count", 0) or 0)


# ── Conferences ──────────────────────────────────────────────────────────────────────────────────────


async def conferences(q: str | None, status: str, skip: int, limit: int, now: datetime) -> tuple[list[Conference], int]:
    query = _search(q, "title.en", "title.si", "title.ta", "venue.name", "venue.city", "slug")
    if status == "upcoming":
        query.update({"status": "published", "ends_at": {"$gte": now}})
    elif status == "past":
        query.update({"status": "published", "ends_at": {"$lt": now}})
    elif status in ("draft", "cancelled"):
        query["status"] = status
    elif status == "hidden":
        query["hidden"] = True
    items = await Conference.find(query).sort("-starts_at").skip(skip).limit(limit).to_list()
    return items, await Conference.find(query).count()


# ── Inbox, feedback, activity ────────────────────────────────────────────────────────────────────────


async def contacts(status: str | None, skip: int, limit: int) -> tuple[list[ContactMessage], int]:
    query: dict[str, Any] = {"status": status} if status else {}
    items = await ContactMessage.find(query).sort("-created_at").skip(skip).limit(limit).to_list()
    return items, await ContactMessage.find(query).count()


async def contact_by_id(message_id: PydanticObjectId) -> ContactMessage | None:
    return await ContactMessage.get(message_id)


async def feedback(
    status: str | None, organizer_id: PydanticObjectId | None, skip: int, limit: int
) -> tuple[list[Feedback], int]:
    query: dict[str, Any] = {}
    if status:
        query["status"] = status
    if organizer_id is not None:
        query["organizer_id"] = organizer_id
    items = await Feedback.find(query).sort("-created_at").skip(skip).limit(limit).to_list()
    return items, await Feedback.find(query).count()


async def feedback_by_id(feedback_id: PydanticObjectId) -> Feedback | None:
    return await Feedback.get(feedback_id)


async def activity(actor_type: str | None, action: str | None, skip: int, limit: int) -> tuple[list[ActivityLog], int]:
    query: dict[str, Any] = {}
    if actor_type:
        query["actor.type"] = actor_type
    if action:
        query["action"] = action
    items = await ActivityLog.find(query).sort("-created_at").skip(skip).limit(limit).to_list()
    return items, await ActivityLog.find(query).count()


async def activity_actions() -> list[str]:
    return sorted(await ActivityLog.get_pymongo_collection().distinct("action"))
