"""Make the database's declared indexes match the models: replace an index whose definition changed (only that one,
by name) and create a missing one. An index no model declares is left alone. The API and worker also do the
"replace" part by themselves when they start; this script is for running it on purpose, and prints what changed.
Documented in docs/backup.md.

Run with `uv run python -m scripts.migrate_indexes` (database: MONGO_DB, default conferencehub).
"""

import asyncio

from app.core.settings import get_settings
from app.db import mongo


async def main() -> int:
    settings = get_settings()
    print(f"Database: {settings.mongo_db}")
    changes = await mongo.migrate_indexes(settings.mongo_url, settings.mongo_db)
    for line in changes:
        print(line)
    if not changes:
        print("Nothing to change: the declared indexes already match the models.")
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
