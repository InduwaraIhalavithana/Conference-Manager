# Requirements

What ConferenceHub must do (FR) and how well (NFR), with the test or measurement behind each line. Built on
2026-12-17 from the feature lists in [FEATURES_AND_TECH.md](FEATURES_AND_TECH.md), the v3 plan's acceptance lines,
[security-checklist.md](security-checklist.md) and the project's quality rules. Updated after the second audit's fix
phases 1-6 (same day).

**Status:** **Met** = a test or a measured run shows it. **Partly** = shown only through the API, in one browser, or
not measured; the gap is named. **Not checked** = nobody looked. Tests are in `api/tests/` (pytest), `web/e2e/`
(Playwright) and `web/tests/unit/` (Vitest).

## Functional requirements

| # | Requirement | Status | Evidence |
|---|---|---|---|
| FR-1 | Browse and search by topic, city and date; map; upcoming and past | Met | `e2e/public.spec.ts`; list 18 ms and text search 16 ms at 3,036 conferences ([quality.md](quality.md)) |
| FR-2 | "Happening now" badge on the home page | Met | `tests/test_final_pass.py` (`happeningNow`) |
| FR-3 | Register with name and email, confirm with a 6-digit code, seat held 24 h | Met | `tests/test_registrations.py`, `test_concurrent_registrations_never_overbook` |
| FR-4 | Waitlist with automatic promotion and email | Met | `test_concurrent_cancellations_promote_exactly_as_many` |
| FR-5 | Ticket page with QR code, calendar links and cancel, usable on a phone | Met | `e2e/ticket-agenda.spec.ts`; `e2e/clipping.spec.ts` (nothing cut off at 390 px in en, si, ta) |
| FR-6 | My agenda (bookmarked sessions) with calendar link | Met | `e2e/ticket-agenda.spec.ts`, `tests/test_feedback.py` |
| FR-7 | Live Q&A: ask, vote, moderate, live updates | Met | `tests/test_questions.py`, `e2e/qa.spec.ts`, 300 live streams in `e2e/fixes.spec.ts` |
| FR-8 | Feedback after check-in; next-day reminder email | Met | `tests/test_feedback.py` (only people who came can rate; asked once the day after) |
| FR-9 | English, Sinhala and Tamil everywhere; light and dark | Met by machine | `tests/unit/messages.test.ts` (every key in all three languages, same placeholders); sweeps of 720 page loads. No native-speaker read (owner decision) |
| FR-10 | Help button and Help & Support page on every page | Met | `tests/unit/page-tours.test.ts`, `e2e/tours.spec.ts` |
| FR-11 | Organizer dashboard with live numbers | Met | `tests/test_live_and_analytics.py`, `e2e/organizer.spec.ts` |
| FR-12 | Conference editor: 3-language text, agenda, tracks, speakers, cover, map pin | Met | `e2e/editor.spec.ts`, `tests/test_conferences.py` |
| FR-13 | Attendees page: search, filter, CSV, reminders | Met | `tests/test_worker.py` (`test_attendee_csv_is_owner_only_and_safe_in_excel`) |
| FR-14 | Check-in desk: camera, typed code, live counts, offline queue | Partly | typed code and offline queue in `e2e/checkin.spec.ts`; **camera scanning and real offline use on a phone not tested** (owner decision) |
| FR-15 | Analytics: sign-ups, arrivals, fill, ratings | Met | `tests/test_live_and_analytics.py` (`test_conference_analytics`) |
| FR-16 | Notifications, settings, organizer feedback to the admin | Met | `tests/test_profile.py` (notifications), `tests/test_admin.py` (feedback round trip) |
| FR-17 | Admin: numbers, organizers (suspend, restore, delete), conferences (hide, show), inbox, activity, system | Met | `e2e/admin.spec.ts`, `tests/test_admin.py` (a delete leaves no row behind and is one transaction) |
| FR-18 | Emails in the attendee's language, retried 3 times | Met | `tests/test_worker.py` (`test_every_email_kind_renders_in_every_language`, retries). A real inbox was not tried (owner decision) |

## Non-functional requirements

| # | Requirement | Status | Evidence |
|---|---|---|---|
| NFR-1 | Security: the OWASP list in [security-checklist.md](security-checklist.md) | Met | the checklist's tests; audit probes of permissions, CSRF, uploads, rate limits and bad input; `pip-audit` and `npm audit` run in CI and pass, with one written exception for pip-audit (CVE-2026-137940 in pillow, no fixed release yet; see A06) |
| NFR-2 | A user's data can be deleted; privacy text exists | Partly | the admin deletes an organizer with everything under their conferences (`test_deleting_an_organizer_leaves_no_row_for_their_conferences`, `test_a_failed_organizer_delete_removes_nothing_and_emails_nobody`); deleting a conference removes its cancelled registrations (`test_deleting_a_conference_removes_cancelled_people`). **An attendee cannot delete their own record**: cancelling keeps name and email until the conference or its organizer is deleted |
| NFR-3 | Performance: Lighthouse at least 90 on desktop | Met in CI | the e2e job's Lighthouse step (`web/lighthouserc.json`); desktop only, by decision. Also run locally 2026-12-17: performance 95-97, the other three 92-100 ([quality.md](quality.md)) |
| NFR-4 | Scale: queries stay fast with thousands of records | Met | 283,184 registrations and 3,036 conferences: admin overview 0.8 ms cached and 162 ms cold, home numbers 21 ms cold ([quality.md](quality.md)); `tests/test_speed.py` |
| NFR-5 | Concurrency: no double booking of the last seat | Met | 60 simultaneous sign-ups on 5 seats gave 5 held and 55 waitlisted; `test_concurrent_registrations_never_overbook` |
| NFR-6 | Usability: a newcomer can finish the main task | Partly | a scripted guest-and-organizer journey passes; **no unaided newcomer test has been run** |
| NFR-7 | Compatibility: current browsers, phone to desktop | Partly | Chromium at 390, 768, 1280 and 1920 px in all languages and themes (`e2e/clipping.spec.ts`, sweeps); **Firefox, Safari, a real phone and Windows 125/150 % scaling not run** |
| NFR-8 | Accessibility: WCAG AA | Met by machine | `e2e/a11y.spec.ts`: axe over guest, organizer and admin pages in 3 languages and 2 themes. No screen-reader session |
| NFR-9 | Reliability: errors masked, retries, graceful when services are down | Met | masked server errors, `/health`, worker retries (`tests/test_worker.py`, worker file about 70 % covered) |
| NFR-10 | Logging and monitoring (local) | Met | request ids and structured logs; admin System card; a mistake in a request is one warning line, a server error keeps its traceback (`tests/test_housekeeping.py`) |
| NFR-11 | Backups with a tried restore | Met | [backup.md](backup.md): `scripts/backup.bat`, `scripts/restore.bat` (counts compared), tried 2026-12-17. Scheduling and alerts are out of scope |
| NFR-12 | Code quality: tests in CI, types, layers, no dead code | Met | ruff, mypy strict, import-linter (3 contracts), pytest, ESLint, tsc, Vitest, unused packages removed |
| NFR-13 | A README, and the project runs from a clone | Met | `README.md`, `setup.bat`, `start-services.bat`; the launchers were last started from a real double-click on 2026-12-17 |
| NFR-14 | Licences of images, fonts and code | Not checked | the project is MIT-licensed ([LICENSE](../LICENSE)); third-party assets have not been audited |
