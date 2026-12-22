<p align="center"><img src="branding/conferencehub-logo-192.png" alt="ConferenceHub logo" width="96"></p>

# ConferenceHub: conference registration and QR check-in for Sri Lanka

**FastAPI · GraphQL · MongoDB · Redis · Next.js 16 · TypeScript** | Waitlists | QR tickets and an offline check-in desk | Live Q&A | Trilingual (English / සිංහල / தமிழ்)

Organizers publish conferences with an agenda, speakers and a venue map. Attendees register in seconds without an
account, confirm with an emailed code and get a QR ticket; a waitlist fills free seats automatically. At the door,
any phone scans tickets, even offline. During the event, ticket holders ask the speakers questions live; afterwards
they rate the sessions. Conferences that are running show as **Happening now** on the home page. Administrators oversee every organizer, conference and message. Every page, email and
notification works in English, Sinhala and Tamil.

**Demo video:** [watch the walkthrough on LinkedIn](https://lnkd.in/p/gj-ebwA3)

**More projects:** [induwara-ihalavithana.vercel.app](https://induwara-ihalavithana.vercel.app)

<p align="center">
  <img src="docs/screenshots/home.jpg" alt="Home page with the next conference and its countdown" width="49%">
  <img src="docs/screenshots/conference.jpg" alt="A conference page with its agenda and registration" width="49%">
</p>

---

## What it does

**Attendees** (no account)
- Browse and search conferences by topic, city and date, or on a map; upcoming and past.
- Register in seconds, confirm the email with a 6-digit code (the seat is held for 24 hours), or join the waitlist.
- Ticket page: QR code, add to calendar, cancel, **My agenda** (save sessions, each to your calendar).
- **Live Q&A:** ask the speakers questions and upvote others', live.
- **Emails that keep people on time:** the day before, about an hour before and when the conference starts.
- **Feedback:** after check-in, rate each session and the conference; a reminder email comes the day after.

**Organizers**
- Dashboard, conference editor (details in three languages, multi-day agendas with tracks, speakers, cover, venue pin).
- Attendees with filters, CSV export and reminders; seats move up from the waitlist automatically.
- **Check-in desk:** camera or typed codes, live numbers from every desk, keeps working offline and syncs later.
- **Analytics:** sign-ups by day, 15-minute arrivals, fill and turn-up, and anonymous attendee feedback.
- **Live Q&A moderation:** questions by votes, live; mark answered or hide.
- Notifications, settings, an offer of a quick tour when new, and messages to the admin team.

**Administrators**
- Platform numbers, organizers (suspend, restore, delete), every conference (hide or show), inbox for contact
  messages and organizer feedback, activity log, and a System page (database, cache, worker, scheduled jobs).

**Everyone**
- **Help on every page:** one button opens a step-by-step guide to that page (19 guides) and a searchable Help & Support page.
- **Language switch that keeps your place:** filters, scroll position and half-typed forms stay.
- A warm light theme and a deep dark one, on any screen from phone to wide monitor; motion respects reduced-motion settings.

<p align="center">
  <img src="docs/screenshots/analytics.jpg" alt="Analytics: fill, turn-up, sign-ups by day and arrivals" width="49%">
  <img src="docs/screenshots/live-qa.jpg" alt="Live Q&A moderation with questions sorted by votes" width="49%">
  <img src="docs/screenshots/home-light.jpg" alt="Home page in the warm light theme" width="49%">
  <img src="docs/screenshots/help.jpg" alt="Help and Support page" width="49%">
</p>

More screenshots: [docs/screenshots](docs/screenshots) (home in Sinhala, browse, ticket, organizer dashboard,
editor, check-in desk, feedback).

---

## Architecture

```mermaid
flowchart LR
    browser["Browser<br/>(Next.js pages, service worker for the offline desk)"] -->|"HTTPS"| web
    subgraph web["web/: Next.js 16"]
        pages["Server-rendered public pages<br/>client areas for organizers and admins"]
    end
    web -->|"GraphQL + REST (/api, same site)<br/>httpOnly cookies, CSRF header"| api
    subgraph api["api/: FastAPI + Strawberry GraphQL"]
        layers["api → services → repositories → db → models → core<br/>(enforced by import-linter)"]
    end
    api --> mongo[("MongoDB 7<br/>replica set, time-series check-ins")]
    api --> redis[("Redis 7<br/>rate limits, sessions, live updates")]
    worker["ARQ worker<br/>emails, reminders, holds, nightly checks"] --> mongo
    worker --> redis
    api -->|"jobs"| redis
```

- **Layers:** each layer of the API imports only the ones below it, and CI checks that the API layer never touches
  the database directly and that business rules never depend on the web framework.
- **Seats are never overbooked:** a seat is taken by one conditional, atomic update inside a MongoDB transaction.
- **Live updates** (check-in desk, live Q&A) go through Redis pub/sub as server-sent events.
- **Background work** (emails in three languages, reminders, releasing unconfirmed holds, the day-after feedback
  email, nightly self-checks) runs in an ARQ worker.
- Every feature and tool explained in plain words: [docs/FEATURES_AND_TECH.md](docs/FEATURES_AND_TECH.md).
- Decisions and their reasons: [docs/adr](docs/adr). The API reference: [docs/graphql-schema.md](docs/graphql-schema.md),
  generated from the code. Security: [docs/security-checklist.md](docs/security-checklist.md) maps the OWASP Top 10
  to this app. What changed when: [CHANGELOG.md](CHANGELOG.md).

| Folder | What is in it |
|---|---|
| [`api/`](api) | FastAPI + Strawberry GraphQL + Beanie (MongoDB) + ARQ worker, with its own [README](api/README.md) |
| [`web/`](web) | Next.js 16 + TypeScript + Tailwind + shadcn/ui + next-intl, with its own [README](web/README.md) |
| [`docs/`](docs) | Decision records, the GraphQL reference, the security checklist and screenshots |
| [`branding/`](branding) | Logo files |
| `docker-compose.dev.yml` | MongoDB (replica set) and Redis for local development |
| `setup.bat`, `start-services.bat`, `stop-services.bat`, [`scripts/`](scripts) | One-click setup, start and stop on Windows |

---

## Run it locally

Needs Docker, [uv](https://docs.astral.sh/uv/) (Python 3.13) and Node 22.

**On Windows:** install uv once from PowerShell (`powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`), run `setup.bat` once (then set `SECRET_KEY` and `ADMIN_INITIAL_PASSWORD` in `api\.env`), then
`start-services.bat` builds the website, starts everything in separate windows and `stop-services.bat` stops it
(`stop-services.bat /keepdb` leaves MongoDB and Redis running). By hand:

```bash
docker compose -f docker-compose.dev.yml up -d          # MongoDB + Redis

cd api
cp .env.example .env                                     # set SECRET_KEY and ADMIN_INITIAL_PASSWORD
uv sync
uv run python -m scripts.seed_demo --yes --password "<choose one>"   # optional: realistic demo data
uv run uvicorn app.main:app --port 8101 --timeout-keep-alive 65                  # API (GraphiQL at /graphql)
uv run arq app.worker.WorkerSettings                     # worker, in a second terminal

cd ../web
npm install
npm run dev                                              # http://localhost:8100, with live reload
```

The website listens on this computer only. To try it on an Android phone, connect it by USB and forward port 8100
in Chrome (`chrome://inspect`, *Port forwarding*): the phone then opens `http://localhost:8100`, camera included.

Emails go to the API log unless Gmail credentials are set (`api/.env`); demo and example addresses are never
emailed. The admin signs in at `/admin/login` with `ADMIN_EMAIL` and the password from `ADMIN_INITIAL_PASSWORD`.

## Tests and CI

| | Command | What |
|---|---|---|
| API | `uv run pytest -q` | 215 tests against real MongoDB and Redis |
| API | `uv run ruff check . && uv run mypy . && uv run lint-imports` | lint, strict types, architecture rules |
| Web | `npm run lint && npm run typecheck && npm test` | ESLint, TypeScript, 55 Vitest tests (translations complete, page guides, formatting) |
| Web | `npm run e2e` | 269 Playwright runs (desktop and phone) with axe accessibility checks, against a running site |

GitHub Actions runs all of these on every pull request, plus a production build, `pip-audit` and `npm audit`, and
Lighthouse (performance, accessibility, best practices and SEO each at least 90 on desktop).

More: [requirements and how each is checked](docs/requirements.md) · [backup and restore](docs/backup.md)
(`scripts\backup.bat`, `scripts\restore.bat`) · [measurements](docs/quality.md) · [decisions](docs/adr/README.md).

---

## Versions

This is **v3**, a rewrite built phase by phase and merged into `main` on 2026-11-23 (see the [changelog](CHANGELOG.md)).
It replaced v2 (FastAPI + SQLAlchemy + PostgreSQL + React/Vite).

## Creator

Designed and built by **[Induwara Ihalavithana](https://github.com/InduwaraIhalavithana)**.

## License

The code is released under the [MIT License](LICENSE). The license covers the source code only: the creator's photo
(`web/public/creator.webp`) and the ConferenceHub name and logo (`branding/`, `web/public/logo.svg`,
`web/public/apple-touch-icon.png`) are not covered and may not be reused without permission.
