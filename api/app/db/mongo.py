"""MongoDB connection: one async PyMongo client per process, Beanie models registered on start."""

import re
from typing import Any

from beanie import init_beanie
from pymongo import AsyncMongoClient
from pymongo.errors import OperationFailure

from app.core.logging import get_logger
from app.models import DOCUMENT_MODELS

_client: AsyncMongoClient[dict[str, Any]] | None = None
_log = get_logger("db")

# MongoDB's answers when an index of the same name or keys exists with other options (IndexOptionsConflict,
# IndexKeySpecsConflict): the models changed an index definition. IndexNotFound is what a drop answers when
# another process (the API and the worker start together) has already dropped it.
_INDEX_CONFLICT_CODES = {85, 86}
_INDEX_NOT_FOUND = 27
_ATTEMPTS = 5


def _conflicting_index_name(err: OperationFailure) -> str | None:
    """The name of the existing index MongoDB refused to put the declared one next to, read from its message:
    'Requested index: { ... name: "x" ...}' (same name, other options) or 'different name: x' (same keys)."""
    text = str(err)
    found = re.search(r'Requested index: \{.*?\bname: "([^"]+)"', text) or re.search(r"different name: ([^\s,]+)", text)
    return found.group(1) if found else None


async def _replace_conflicting_indexes(client: AsyncMongoClient[dict[str, Any]], db_name: str) -> list[str]:
    """Find the models whose declared indexes conflict with the database and drop just that one index of each (by
    name); beanie then creates the declared one. Nothing else is dropped: not other indexes, and not the index
    MongoDB itself keeps on the time-series collection. Returns "collection: name" for each index dropped."""
    dropped: list[str] = []
    for model in DOCUMENT_MODELS:
        for _ in range(_ATTEMPTS):
            try:
                await init_beanie(database=client[db_name], document_models=[model])
                break
            except OperationFailure as err:
                name = _conflicting_index_name(err)
                collection = model.get_settings().name
                if err.code not in _INDEX_CONFLICT_CODES or name is None or collection is None:
                    raise
                _log.warning("index_definition_changed", database=db_name, collection=collection, index=name)
                try:
                    await client[db_name][collection].drop_index(name)
                except OperationFailure as drop_err:
                    if drop_err.code != _INDEX_NOT_FOUND:  # someone else just dropped it: fine
                        raise
                dropped.append(f"{collection}: {name}")
    return dropped


async def _init_models(client: AsyncMongoClient[dict[str, Any]], db_name: str) -> list[str]:
    """Bind the models and create their declared indexes, replacing a conflicting one. Returns what was replaced."""
    replaced: list[str] = []
    for attempt in range(_ATTEMPTS):
        try:
            await init_beanie(database=client[db_name], document_models=DOCUMENT_MODELS)
            return replaced
        except OperationFailure as err:
            if err.code not in _INDEX_CONFLICT_CODES or attempt == _ATTEMPTS - 1:
                raise
            replaced += await _replace_conflicting_indexes(client, db_name)
    return replaced  # unreachable: the last attempt returns or raises


async def connect(url: str, db_name: str) -> None:
    """Connect and create the indexes the models declare. When a declared index changed (new weights, new options),
    MongoDB refuses to create it next to the old one: that one old index is replaced instead of stopping the start."""
    global _client
    _client = AsyncMongoClient(url, tz_aware=True)
    await _init_models(_client, db_name)


async def migrate_indexes(url: str, db_name: str) -> list[str]:
    """Make the declared indexes of `db_name` match the models, and say what changed: "<collection>: replaced <name>"
    or "<collection>: created <name>". An index no model declares is left alone. Used by scripts/migrate_indexes.py."""
    client: AsyncMongoClient[dict[str, Any]] = AsyncMongoClient(url, tz_aware=True)
    try:
        before = await _index_snapshot(client, db_name)
        await _init_models(client, db_name)
        after = await _index_snapshot(client, db_name)
    finally:
        await client.close()
    lines: list[str] = []
    for collection in sorted(after):
        old, new = before.get(collection, {}), after[collection]
        for name in sorted(new):
            if name in old and old[name] != new[name]:
                lines.append(f"{collection}: replaced {name}")
            elif name not in old:
                lines.append(f"{collection}: created {name}")
    return lines


async def _index_snapshot(client: AsyncMongoClient[dict[str, Any]], db_name: str) -> dict[str, Any]:
    database = client[db_name]
    return {
        name: await database[name].index_information()
        for name in await database.list_collection_names()
        if not name.startswith("system.")
    }


async def disconnect() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None


def client() -> AsyncMongoClient[dict[str, Any]]:
    if _client is None:
        raise RuntimeError("MongoDB is not connected")
    return _client


async def ping() -> bool:
    if _client is None:
        return False
    try:
        await _client.admin.command("ping")
    except Exception:
        return False
    return True
