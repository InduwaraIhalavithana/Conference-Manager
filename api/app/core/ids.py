"""One way to turn text into a MongoDB id."""

from beanie import PydanticObjectId
from bson.errors import InvalidId


def parse_object_id(value: object) -> PydanticObjectId | None:
    """The id for `value`, or None when it is not one (garbage, empty, wrong type). Only the parsing is guarded:
    a database error is never turned into "not found" here."""
    if value is None:  # ObjectId(None) would quietly invent a new id
        return None
    try:
        return PydanticObjectId(value)  # type: ignore[arg-type]
    except (InvalidId, TypeError, ValueError):
        return None
