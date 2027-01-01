# ConferenceHub web app

Next.js 16 (App Router, server components, `cacheComponents`), TypeScript, Tailwind CSS v4, shadcn/ui and next-intl (`/en`, `/si`, `/ta`). Overview: [project README](../README.md).

```bash
npm install
npm run dev          # http://localhost:8100 (needs the API on :8101, see ../api/README.md)
npm run codegen      # GraphQL types; export the schema first: uv run python -m scripts.export_schema (in ../api)
npm run lint
npm run typecheck
npm test             # Vitest: translations complete, date and number formatting
npm run e2e          # Playwright + axe against the running site
npm run build
```

## Pages

All under `/[locale]`.

| Path | Pages |
|---|---|
| `/`, `/conferences` | Home; browse with filters, list or map |
| `/c/[slug]` | Conference, agenda and registration |
| `/ticket/[code]`, `/ticket/[code]/qa` | Ticket, personal agenda, ratings; live Q&A |
| `/login`, `/register`, `/forgot`, `/reset` | Organizer accounts |
| `/dashboard/...` | Conferences and editor, attendees, check-in desk, Q&A moderation, analytics, settings, help |
| `/admin/...` | Organizers, conferences, inbox, activity, system status |
| `/about`, `/contact`, `/privacy`, `/terms` | Information pages |

The check-in desk scans with BarcodeDetector (jsQR as a fallback); offline scans wait in IndexedDB and sync later.

## Guided tours

The **Need help?** button (`src/components/tour/tour.tsx`) walks through a page. Steps point at `data-tour="..."` elements, with text in `tour_<page>_<n>_title` / `_body` in every language. When a page changes, update its tour in the same pull request.

## Settings

| Variable | Default | Used for |
|---|---|---|
| `API_URL` | `http://127.0.0.1:8101` | Where server components send GraphQL, and where `/api/*` is proxied (so cookies are first-party) |
| `SITE_URL` | `http://localhost:8100` | Absolute links in metadata, the sitemap and share images |
| `E2E_BASE_URL` | `http://localhost:8100` | The site Playwright tests |
| `E2E_ORGANIZER_EMAIL`, `E2E_ORGANIZER_PASSWORD` | `e2e.organizer@example.com`, none | The test organizer Playwright signs in as; create it with `uv run python -m scripts.e2e_account` in `../api` (refuses to run in production). Without a password the organizer tests are skipped. |
| `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` | `e2e.admin@example.com`, none | A throw-away test admin, made by the same script when `E2E_ADMIN_PASSWORD` is set (never the real admin). Without it the admin tests are skipped. |

Security headers (CSP, frame, referrer, permissions, HSTS in production) are set in `next.config.ts`; see `../docs/security-checklist.md`.
