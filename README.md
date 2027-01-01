<p align="center"><img src="branding/conferencehub-logo-192.png" alt="ConferenceHub logo" width="96"></p>

# ConferenceHub: conference registration and QR check-in for Sri Lanka

Organizers publish conferences; attendees register without an account, confirm with an emailed code and get a QR ticket; any phone checks them in at the door, even offline. Every page, email and notification works in English, සිංහල and தமிழ்.

**[Demo video](https://lnkd.in/p/gj-ebwA3)** · **[Features and tech in plain words](docs/FEATURES_AND_TECH.md)** · **[Changelog](CHANGELOG.md)**

<p align="center">
  <img src="docs/screenshots/home.jpg" alt="Home page with the next conference and its countdown" width="49%">
  <img src="docs/screenshots/conference.jpg" alt="A conference page with its agenda and registration" width="49%">
  <img src="docs/screenshots/analytics.jpg" alt="Analytics: fill, turn-up, sign-ups by day and arrivals" width="49%">
  <img src="docs/screenshots/live-qa.jpg" alt="Live Q&A moderation with questions sorted by votes" width="49%">
</p>

More in [docs/screenshots](docs/screenshots).

## Features

- **Attendees:** browse by topic, city, date or map; waitlist; ticket with QR code and calendar; personal agenda; live Q&A; reminders; session ratings
- **Organizers:** multi-day agendas with tracks and speakers, attendee list with CSV export, offline-capable check-in desk, analytics and feedback, Q&A moderation
- **Administrators:** manage organizers and conferences, inbox, activity log, system status
- **Everyone:** a guide on every page, language switch that keeps your place, light and dark themes
- **Seats are never overbooked:** one atomic update inside a MongoDB transaction

## Tech

| Part | Technologies |
|---|---|
| [`web/`](web/README.md) | Next.js 16, TypeScript, Tailwind CSS v4, shadcn/ui, next-intl |
| [`api/`](api/README.md) | Python 3.13, FastAPI, Strawberry GraphQL, Beanie, ARQ worker |
| Data | MongoDB 7, Redis 7 |
| Quality | pytest, Vitest, Playwright with axe, Lighthouse CI, Ruff, mypy, import-linter |

```mermaid
flowchart LR
    browser["Browser<br/>(service worker for the offline desk)"] --> web["Next.js web app"]
    web -->|"GraphQL + REST<br/>httpOnly cookies, CSRF header"| api["FastAPI + Strawberry"]
    api --> mongo[("MongoDB 7")]
    api --> redis[("Redis 7<br/>limits, live updates, jobs")]
    worker["ARQ worker<br/>emails, reminders"] --> mongo
    worker --> redis
```

More: [decisions](docs/adr/README.md) · [requirements](docs/requirements.md) · [measurements](docs/quality.md) · [security (OWASP Top 10)](docs/security-checklist.md) · [GraphQL reference](docs/graphql-schema.md)

## Run it locally

Needs Docker, [uv](https://docs.astral.sh/uv/) (Python 3.13) and Node 22.

**Windows:** install uv once (`powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`), run `setup.bat`, set `SECRET_KEY` and `ADMIN_INITIAL_PASSWORD` in `api\.env`, then run `start-services.bat`. Stop with `stop-services.bat` (`/keepdb` leaves the databases running).

**By hand:**

```bash
docker compose -f docker-compose.dev.yml up -d          # MongoDB + Redis

cd api
cp .env.example .env                                     # set SECRET_KEY and ADMIN_INITIAL_PASSWORD
uv sync
uv run python -m scripts.seed_demo --yes --password "<choose one>"   # optional demo data
uv run uvicorn app.main:app --port 8101 --timeout-keep-alive 65
uv run arq app.worker.WorkerSettings                     # second terminal

cd ../web
npm install
npm run dev                                              # http://localhost:8100
```

- Admin sign-in is at `/admin/login` with `ADMIN_EMAIL` and `ADMIN_INITIAL_PASSWORD`.
- Emails go to the log unless Gmail credentials are set in `api/.env`.
- Backup and restore: `scripts\backup.bat`, `scripts\restore.bat` ([details](docs/backup.md)).

## Tests and CI

| Part | Command | What |
|---|---|---|
| API | `uv run pytest -q` | 232 tests on real MongoDB and Redis |
| API | `uv run ruff check . && uv run mypy . && uv run lint-imports` | Lint, strict types, architecture rules |
| Web | `npm run lint && npm run typecheck && npm test` | ESLint, TypeScript, 55 Vitest tests |
| Web | `npm run e2e` | 269 Playwright runs (desktop and phone) with axe, against a running site |

GitHub Actions runs these on every pull request, plus a production build, dependency audits and Lighthouse (all four scores at least 90 on desktop).

## Creator and licence

Designed and built by **[Induwara Ihalavithana](https://github.com/InduwaraIhalavithana)** ([more projects](https://induwara-ihalavithana.vercel.app)). This is v3, a rewrite of an earlier FastAPI + PostgreSQL + React version.

Copyright (c) 2026 Induwara Ihalavithana. All rights reserved. This covers the source code, the creator's photo
(`web/public/creator.webp`) and the ConferenceHub name and logo (`branding/`, `web/public/logo.svg`,
`web/public/apple-touch-icon.png`). Nothing may be reused without permission.
