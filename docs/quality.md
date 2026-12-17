# Quality measurements

Numbers measured on a throwaway copy, never on the live database. Add a section per measurement.

## Speed at scale (2026-12-17, audit item C2-M3)

**Data:** a scratch MongoDB 7 (single-node replica set) and Redis 7 of their own, holding 3,036 conferences and
283,184 registrations (the 2026-12-14 backup multiplied, `conference-manager-audit-scripts/2026-12-17/scale.js`).
**Method:** each function was called in the API process (`services.admin.overview`, `services.stats.platform_stats`),
7 times with the cache emptied before each call, then 15 times warm. One machine, one run; the cold figures vary
by a few ms. The 283k rows are all older than a week, so the week count itself returns 0 in both runs.

| Call | Before | After |
| --- | --- | --- |
| Admin overview, first call after the cache expires | median 286 ms (max 298) | median 162 ms (max 169) |
| Admin overview, every other call | median 284 ms (every call) | 0.8 ms (30 s cache) |
| Home page numbers, first call after the cache expires | median 166 ms (max 167) | median 21 ms (max 22) |
| Home page numbers, cached | 0.8 ms | 0.8 ms |
| 20 simultaneous requests after the cache expired | 20 recomputations, 772 ms | 1 recomputation, 65 ms |

The audit saw 1.03 s for the first home page call; on this run it was 166 ms before the change, so the saving is
real but the absolute "before" depends on how warm MongoDB's cache is.

**What changed**
- New index `registrations {created_at: 1, active: 1}` (`created_at_active`). The sign-ups-this-week counts (the
  admin one without `active`, the home page one with it) are now answered from the index alone: 121 ms to 1 ms in
  the shell.
- Both numbers are cached in Redis (`services/cache.py`): home page 60 s, admin overview 30 s. When the cache is
  empty one request takes a short lock (10 s, released by token), recomputes and stores; the others wait for its
  answer. If the holder fails, a waiter does the work itself, so nothing hangs.
- Admin actions (suspend, restore, delete organizer, hide or show a conference, contact and feedback replies) drop
  the overview cache, so an admin never sees a stale number after their own click. Sign-ups, publishing and contact
  form messages by other people show up within 30 s.

**Not improved:** the total of active registrations (`status` in held, registered, waitlisted) still reads every
index key, about 80 to 130 ms at 283k registrations, whichever index is used. It now runs at most once per 30 s.
Summing the conference counters instead would be faster but would trust the counters over the registrations.

**Index on the live database.** `init_beanie` creates declared indexes when the API starts, so a restart creates
`created_at_active` by itself; nothing to run by hand and no old index changes (a new name, so no conflict like
C2-M7). The build cost 0.34 s extra on the 283k copy (start-up 725 ms against 384 ms), and the second start took
56 ms. MongoDB 7 builds indexes without blocking reads or writes, but the API waits for the build before it serves.
The live database has no registrations yet, so it is instant there.

## Lighthouse on this computer (2026-12-17, audit item Low 19)

The audit could not run Lighthouse here: it was pointed at the Chromium that Playwright downloads, which fails to start
under Lighthouse's launcher ("spawn UNKNOWN"). The installed Chrome works. From a copy of `web/` that is built
and running (`npm run build`, then `npm start`), with the same command CI uses:

```powershell
$env:CHROME_PATH = "C:\Program Files\Google\Chrome\Application\chrome.exe"
npx -y @lhci/cli@0.14.0 autorun
```

`web/lighthouserc.json` lists pages on port 8100 (the live site); to measure a scratch copy on another port, change the
port in a copy of that file, not in the repository. Each of the 5 pages is run 3 times (about 15 minutes in all); the
run must not share the machine with a test run, or the performance score drops.

**Result on the production build, desktop preset, median of 3 runs** (a scratch copy on port 8110 with sample data;
the assertions of `lighthouserc.json` all passed):

| Page | Performance | Accessibility | Best practices | SEO |
| --- | --- | --- | --- | --- |
| `/en` | 95 | 100 | 100 | 100 |
| `/en/conferences` | 97 | 100 | 100 | 100 |
| `/en/c/spike-colombo-tech-summit` | 96 | 100 | 100 | 92 |
| `/si/about` | 97 | 100 | 100 | 100 |
| `/ta/contact` | 97 | 100 | 100 | 100 |
