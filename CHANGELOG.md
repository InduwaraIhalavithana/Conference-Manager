# Changelog

v3 is a rewrite of ConferenceHub on new technology, built on a `v3` branch phase by phase (each phase one or more
reviewed pull requests with its own tests) and merged into `main` on 2026-11-23.

## 3.0.0 fixes (2026-12-22)

- A cancelled or ended conference no longer promotes anyone from its waitlist.
- Deleting a conference also removes its cancelled registrations, their questions, ratings and check-ins, and the
  notifications naming them. A sign-up arriving at the same moment stops the delete.
- Changing the password ends reset links sent earlier.
- Organizer and admin sign-in are limited per account as well as per address. A browser that has signed in before has
  its own allowance (a new `cm_device_*` cookie, listed on the privacy page).
- Changing a conference's dates or times emails everyone registered, and the reminder and start emails are sent again
  for a new start.
- Titles and feedback subjects are kept on one line, so a line break can no longer break an email.
- CI ignores CVE-2026-137940 in pillow until a fixed release is out; Dependabot skips arq 0.26 and later; every
  version label says 3.0.0.

## v3 (finished 2026-12-17)

### Docs and housekeeping (2026-12-17)
- `docs/requirements.md`: the functional and non-functional requirements, each with the test or measurement behind it.
- `docs/backup.md`, `scripts/backup.bat` and `scripts/restore.bat`: back up the database and the uploaded images, restore
  into a test database and compare the document counts per collection. Tried on a scratch MongoDB.
- A changed index definition no longer stops the API or worker from starting: only the conflicting index is dropped
  (by name) and recreated, and a warning is logged; other indexes are left alone, and the API and worker may do it at
  the same time. `uv run python -m scripts.migrate_indexes` does the same on purpose and lists what changed.
- One helper (`app/core/ids.py`) turns text into a MongoDB id; it replaces eight copies of the same `try`/`except`.
  A bad `keep` id in "sign out other devices" no longer raises.
- A mistake in a GraphQL request (unknown field, bad enum value, number too large) is logged as one warning line
  instead of an error with a traceback; real server errors keep their traceback.
- `scripts/e2e_account.py` accepts any test admin address (the username comes from the address) and prints the database.
- `web/tests/unit/client-address.test.ts` checks `client-address.cjs` and fails when the Next.js version changes, as
  a reminder to rerun the rate-limit and live-stream tests.

### Shared UI pieces (2026-12-17)
- New `Card`, `Progress`, `Select` and `Badge` in `web/src/components/ui` replace the copies written out page by page
  (59 card boxes, 5 progress bars, 10 selects, 21 status pills). The pages look the same as before (pixel-compared).
- The admin organizer list says "1 conference" instead of "1 conferences" in English.
- Removed the unused direct packages `clsx`, `tailwind-merge` and `@urql/core` (the first and last are still installed
  by other packages).
- A unit test fails if the card box, progress bar, native select or status pill is written out again outside `ui/`.

### Speed at scale (2026-12-17)
- The admin overview and the home page figures no longer scan every registration on each call: a new index on
  `registrations (created_at, active)`, a 30 s cache for the admin overview, and a lock so that when the home page
  cache expires only one request recomputes it. Measurements in `docs/quality.md`.

### Public-page restyle (2026-12-13)
- A shorter home page: search, topics and live figures at the top, upcoming conferences as rows beside the cities,
  and one strip for organizers in place of the feature and step cards.
- One sky and indigo colour family, and drawn cover art per topic where a conference has no cover image.
- **Need help?** moved from a floating button to the top bar, so it covers nothing.
- About, sign-in, Help, legal, ticket, dashboard and analytics pages tidied to match; the admin overview shows the next
  conferences and its guide covers them.
- Phone fixes: admin organizer and conference rows no longer overlap in Tamil, and long Tamil labels stay inside their
  boxes.

### Final fix pass (2026-12-13)
- Published conferences keep their seat limit and city or online link; one with an agenda can be moved to new dates.
- Two tabs renewing a sign-in at once no longer sign you out; parallel wrong codes get five checks only.
- Image upload and the attendee list download work after 15 minutes without activity.
- Signing out warns about ticket scans still waiting on the device. A desk opened offline stays open when the
  connection returns, and its live numbers come back after signing in from another tab.
- No "starts soon", "started" or feedback emails for hidden conferences; internal error text is no longer sent to
  browsers; a visitor hanging up is no longer counted as a server error.
- An unknown address shows the site's own page in the reader's language. Phone fixes (Tamil About and Contact,
  editor tabs), a smaller empty cover box on wide screens, the city named once, a 30-day chart with quiet days.
- More than 256 open live pages no longer make every other request wait; random "server problem" errors after a
  quiet moment are gone (the API keeps idle connections longer than the website).
- Long Tamil and Sinhala words no longer spill out of titles and cards; the "waiting for email confirmation" badge
  is readable in the light theme; the home search and the contact topics show keyboard focus; a tall guide step starts
  at its top; the menu button's loading placeholder is hidden from screen readers.
- The local website listens on this computer only (`127.0.0.1`); `minimatch` updated (development packages).

### Live pages and sign-in limits (2026-12-13)
- Many open live pages no longer stop sign-in: each API process now listens to Redis once for all of them.
- A made-up `X-Forwarded-For` header no longer gets its own sign-in limit; the website replaces it with the
  visitor's real address (`web/client-address.cjs`).

### Larger top bar (2026-12-13)
- The top bar is taller, with a larger logo, name and links, in line with the other projects.

### Check-in desk (2026-12-13)
- A scan saved offline now stays on the device until the server has decided about the ticket; being signed out or
  sending too many at once no longer deletes it. Refused scans stay listed until dismissed.
- A desk opened from anywhere in the site can be reloaded offline and keeps taking scans.
- The live numbers come back after the sign-in is renewed, and the typed code box has its full width on phones.

### Local ports swapped (2026-12-13)
- Website 8100, API 8101 (they were the other way round). Sync waiting offline scans before updating: the browser
  keeps them under the old address.

### Faster local start
- `start-services.bat` now runs a production build of the website, so pages open quickly. Use `npm run dev` for
  live reload while editing. The Next.js developer button is hidden.

### Local ports (2026-12-12)
- Website 8101, API 8100, MongoDB 8102, Redis 8103, so all local projects can run side by side.

### Help and support (2026-11-30)
- A Help menu in the same corner of every page, a public Help & Support page with searchable answers, guides for Home,
  Browse, Activity and System, and a one-time tour invitation for new organizers.
- Three pages no longer scroll sideways on phones in Tamil.

### Site polish (2026-11-23)
- "Happening now" on the home page; emails about an hour before a conference and when it starts.
- Changing language keeps the theme, filters, place on the page and typed text.
- A warm coastal light theme, page and scroll motion, and clearer Sinhala and Tamil wording.
- Organizer and admin pages no longer scroll sideways on phones.

### Phase 8: data move and docs (2026-11-23)
- **#83** Script that moves the v2 data into v3: organizers keep their passwords (upgraded to Argon2 at the next
  sign-in) and photos, the admin keeps the v2 password; test accounts' rows stay behind. Dry run first; refuses a
  production database without `--production`.
- **#84** Demo data set for MongoDB: 24 organizers, about 55 conferences, 6,500 registrations, check-ins, ratings
  and live Q&A, using only never-emailed demo addresses; `--remove` takes it all away.
- **#85** v2 removed from the `v3` branch; new README with an architecture diagram and screenshots.
- Decision records for ARQ and cookie sessions, a generated GraphQL reference (`docs/graphql-schema.md`, checked in
  CI) and this changelog.

### Phase 6: new features (2026-11-23)
- **#76** Session bookmarks on the ticket page (with calendar links), session and conference ratings from people
  who were checked in, a feedback email the day after, and anonymous results for organizers.
- **#77** Live Q&A for ticket holders (ask, upvote, live updates) with moderation for organizers.
- Certificates were dropped (PDF libraries could not shape Sinhala and Tamil reliably).

### Phase 5: organizer and admin areas (2026-11-22)
- **#63** Sign-in pages, organizer dashboard, settings, notifications.
- **#64** Conference editor (three languages, multi-day agenda, tracks, speakers, cover, map) and the attendees page.
- **#65** Check-in desk (camera or typed codes, live numbers, works offline) and analytics.
- **#66** Admin area (organizers, conferences, inbox, activity, System page) and organizer help with feedback.
- **#67** Guided tours on every main page and a check-in picker, closing the gaps found by a v2 feature check.
- **#68** Stopped end-to-end tests failing on first CI runs (test-only rate-limit scale) and fixed a check-in desk
  bug that dropped codes typed during another check.

### Phase 4: public site (2026-11-22)
- **#48** Next.js foundation, home page and browse page (search, filters, map).
- **#49** Conference page and the registration flow.
- **#50** Ticket, about, contact and legal pages, SEO, Playwright and axe tests.
- **#51** Lighter pages and a Lighthouse check in CI (each category at least 90 on desktop).

### Phases 0 to 3: the API (2026-11-21)
- **#4** Spike: a Next.js server component reading MongoDB through GraphQL.
- **#16** Layered FastAPI + Strawberry backend, MongoDB models, cookie-based auth with refresh rotation and CSRF.
- **#24** Conferences, agenda, search and image uploads.
- **#35** Registrations with atomic seat limits, waitlist and check-in.
- **#36** ARQ worker, queued trilingual email, scheduled jobs, `.ics` and CSV.

Phase 7 (AI features) was dropped. Phase 9 (going live) and Phase 10 (launch) are next.
