# ConferenceHub API

Async FastAPI, Strawberry GraphQL, MongoDB (Beanie) and Redis, on Python 3.13 with uv. Overview: [project README](../README.md).

## Run it

```bash
docker compose -f ../docker-compose.dev.yml up -d     # MongoDB (replica set) + Redis
cp .env.example .env                                  # then set SECRET_KEY and ADMIN_INITIAL_PASSWORD
uv sync
uv run python -m scripts.seed_spike                   # a dozen sample conferences (what CI tests against)
uv run python -m scripts.seed_demo --yes --password "<choose>"   # or the full demo data set (see below)
uv run uvicorn app.main:app --port 8101 --timeout-keep-alive 65 --reload      # GraphiQL at http://localhost:8101/graphql
```

Checks (the same ones CI runs):

```bash
uv run ruff check . && uv run ruff format --check .
uv run mypy app scripts tests        # strict
uv run lint-imports                  # architecture rules below
uv run pytest -q                     # needs the Docker MongoDB and Redis
```

## Architecture

```mermaid
flowchart TB
    web["Next.js web app (web/)"] -->|"GraphQL over HTTP, httpOnly cookies + CSRF header"| api

    subgraph api["API process (app/)"]
        direction TB
        main["main.py: settings, logging, Sentry, middleware, routers"]
        gql["api/: GraphQL schema, context, cookies, REST (health, csrf)"]
        svc["services/: business rules (auth, rate limits, email, conferences)"]
        repo["repositories/: every MongoDB and Redis read and write"]
        db["db/: MongoDB and Redis connections"]
        models["models/: Beanie documents"]
        core["core/: settings, errors, passwords, tokens, email codes, logging"]
        main --> gql --> svc --> repo --> db --> models --> core
    end

    db --> mongo[("MongoDB 7")]
    db --> redis[("Redis 7")]
```

Each layer imports only the ones below it. CI (`lint-imports`) also checks that:

- the API layer never touches the database or Redis, only services;
- services and everything below never import FastAPI, Starlette or Strawberry.

Patterns: Repository, Strategy (email senders, search), Unit of Work, typed errors as data.

## Accounts

- Sign-up is confirmed by a 6-digit emailed code (15 minutes, 5 tries; only an HMAC is stored).
- Two `httpOnly`, `SameSite=Lax` cookies: a 15-minute access token and a 30-day refresh token, rotated on every use. Reusing an old one revokes the session.
- Every mutation needs a matching `X-CSRF-Token` header. Passwords are Argon2id. Sign-in, sign-up and codes are rate limited.
- The admin is created on first start from `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD`.

## Conferences and registrations

- A conference is one MongoDB document, with its venue, tracks, speakers and sessions. Saves use a revision check.
- Agenda rules: sessions fall on a conference day and never share a room at the same time.
- Public queries use Relay cursors, sort by date or distance, and search all three languages.
- **Seats can never be overbooked:** an atomic increment inside a transaction. A test fires 200 registrations at 25 seats and exactly 25 get one.
- A seat is held 24 hours until the emailed code is entered; confirmed waitlisters move up, oldest first.
- Uploads are re-encoded to WebP without metadata.

## Worker and email

```bash
uv run arq app.worker.WorkerSettings
```

Emails are sent through Gmail SMTP in the reader's language, up to 3 tries. Without `GMAIL_USER` and `GMAIL_APP_PASSWORD` they are logged; demo addresses are never emailed. `EMAIL_DELIVERY=log` skips the worker in development.

| Job (safe to run twice) | When |
|---|---|
| Release expired holds, promote the waitlist | every 10 minutes |
| Day-before reminders | hourly |
| Fix seat counter drift; delete unverified organizers and unused uploads | nightly |

## Sample data

- `uv run python -m scripts.seed_spike`: a dozen sample conferences (used by CI). `--remove` deletes them.
- `uv run python -m scripts.seed_demo --yes --password "<choose>"`: the full demo set (organizers, conferences, registrations, check-ins, ratings). `--yes --remove` deletes it; a production database also needs `--production`.

## Moving v2 data

`scripts/migrate_v2.py` imports organizers, password hashes, photos, notifications and activity from a JSON export of v2's PostgreSQL. It is a dry run without `--yes` and refuses production without `--production`. The export holds password hashes: keep it in the git-ignored `backups/` folder.

```
# read-only on v2: one JSON array per table
psql "$V2_URL" -At -c "select coalesce(json_agg(row_to_json(t)), '[]'::json) from organizers t" > ../backups/v2-export/organizers.json
# (the same for admins, notifications, activity_logs, feedback, contact_messages)

uv run python -m scripts.migrate_v2 ../backups/v2-export --uploads ../backups/v2-local-files-2026-11-23/uploads         # dry run
uv run python -m scripts.migrate_v2 ../backups/v2-export --uploads ../backups/v2-local-files-2026-11-23/uploads --yes   # write
```
