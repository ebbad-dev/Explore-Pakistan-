# Implementation Progress

## Phase 0 — Repository inspection and baseline ✅ complete
Full inventory in `docs/PROJECT_AUDIT.md`. Git initialized, baseline committed (`4f2455e`).
Destination count corrected from an initially-wrong 38 to the real **16** (see audit doc's
correction note); package count (11) independently re-verified and correct.

## Phase 1 — Frontend modularization + Express foundation ✅ complete

**Security (isolated commit, before modularization):**
- `react-router-dom` v6.28 → **v7.18.7** (`4b92d6b`). Fixed known CVEs (open-redirect
  bypass, ReDoS in route matching). Declarative API (BrowserRouter/Routes/Route/Link/
  NavLink/useLocation/useNavigate/useParams/useSearchParams) unchanged between v6/v7, so
  no API migration was needed — only exporting `App` and guarding the `createRoot()`
  bootstrap so the module is test-importable. Verified: all 20 routes + 404, URL-synced
  `/explore` filters, `history.back()/forward()`, dynamic `/destinations/:id` routing —
  via a real `BrowserRouter` render in jsdom (`src/routing.test.jsx`). `npm audit`: 0
  vulnerabilities before and after.

**Frontend data/logic extraction**, each step: extract → build → test → commit:
- `src/data/taxonomy.js`, `destinations.js` (16), `packages.js` (11), `membership.js` (3),
  `stories.js` (9) + `STORY_CATEGORIES` (8), `quiz.js` (8), `content.js` (packing rules,
  FAQ ×9, season guide, curated routes ×5, hero media).
- `src/utils/domain.js` — every pure domain function named in the brief
  (filterDestinations, sortDestinations, rankDestinations, calculateBudget, memberPrice,
  buildItinerary, generateConciergeResponse, buildPackingList, parseConciergeMessage,
  trip helpers, Maps URL builders, haversineKm) plus entity lookups.
- `src/utils/storage.js` + `src/hooks/usePersistentState.js` — localStorage layer.
- `src/utils/media.js` — destination photo resolution.
- `main.jsx`: **5,356 → 3,942 lines.** Build output and bundle size verified unchanged
  at every step. 111 frontend tests passing (was 0 at Phase 0 start).

**4 real pre-existing bugs found during extraction** (plain variable moves don't trip
Vite's import-analysis, which checks syntax, not whether every free identifier resolves
at runtime) — `domain.js` was initially missing imports for 6 lucide icons, `SEASONS`,
`DIFFICULTIES`, `DURATIONS`, `STORY_CATEGORIES`; `FILTER_KEYS`/`EMPTY_FILTERS`/
`DEFAULT_BUDGET` weren't re-exported for components still in `main.jsx` that reference
them. Caught by strengthening `routing.test.jsx` to assert the per-route error-boundary
fallback never renders — the original check (header present) passed even when a child
component below it threw and was silently swallowed. All fixed and verified; see commit
`18f7b16` for the full list.

**Backend foundation:** `server/` Express app — Helmet, CORS allowlist, rate limiting,
request-id correlation, centralized error handler, `{success, message, data|errors}`
response envelope, `/api/v1/health/live` + `/health/ready`. Reads `PORT` from env, binds
default `0.0.0.0`, ready for Render per the brief's deployment requirements.

**Docker Compose** for local MongoDB dev written (`docker-compose.yml`, named volume,
host-only port binding) but **not yet verified end-to-end** — Docker Desktop's daemon
is not running on this machine and wasn't started automatically (a GUI app with real
resource cost; needs your go-ahead or you starting it directly).

**Email service**: provider-agnostic abstraction (`server/src/services/email/`), mock
provider for dev/test (default, no network calls), Resend provider lazy-loaded once
`EMAIL_PROVIDER_API_KEY`/`EMAIL_FROM` are set. Templates for all 4 required emails
(verification, password reset, booking confirmation — explicitly not a reservation
confirmation — booking status). 9 tests passing including HTML-escaping of user input.

## Phase 2 — MongoDB models, seed, destination/package REST APIs ✅ complete

- `Destination` and `Package` Mongoose models (`server/src/modules/*/*.model.js`):
  validated enums mirroring the frontend taxonomy, required `https://` operator source
  URLs, `bookingMode` locked to `'inquiry-only'` (brief §14 — no fake availability/
  payment), indexes (region, categories, text search, destinationSlugs, isPublished).
- `server/src/scripts/seed.js`: imports the frontend's **actual** `src/data/*.js` files
  directly (no hand-copied snapshot to drift from), maps every field, upserts by slug,
  verifies every seeded record against its source field-for-field, reports
  inserted/updated/unchanged counts.
- `GET /api/v1/destinations` (region/category/season/difficulty/text-search filters,
  pagination, zod-validated — invalid enum values get 400, not silently ignored),
  `GET /api/v1/destinations/featured`, `GET /api/v1/destinations/:slug`,
  `GET /api/v1/packages` (destination/day-range/text filters), `GET /api/v1/packages/:slug`.

**Verified for real, not just written:** since Docker isn't up, added
`mongodb-memory-server` (dev-only, runs a real `mongod` binary in-process, no Docker
needed) and ran the seed script and both APIs against a disposable database — 26/26
server tests passing. Also ran the seed script's actual CLI entrypoint directly via
`node` (not just through Vitest's module loader) and caught a real Windows-only bug:
`import()` of a raw `D:\...` path is rejected by Node's ESM loader outside a bundler —
fixed with `pathToFileURL()`. A second bug in the idempotency report (every re-run
showed "updated" instead of "unchanged" because the comparison included `updatedAt`)
was also caught and fixed this way. `npm audit`: 0 vulnerabilities.

## Next milestone: Phase 5 (Authentication) — or Docker verification first

Per the brief's phase order, Phase 3/4 (connect existing public pages to the database)
would come next, but since Phase 2's APIs already exist and are verified, the more
valuable next step is your call:

1. **Verify Docker Compose for real** — start Docker Desktop, run
   `docker compose up -d`, confirm `/api/v1/health/ready` goes green against it, run
   the seed script against the real local MongoDB (not just the in-memory test one).
2. **Phase 3/4**: wire the frontend's `/explore`, `/destinations/:id`, `/packages` pages
   to call these new APIs instead of the static `DESTINATIONS`/`TOUR_PACKAGES` arrays —
   this is the first visible behavior change, worth doing carefully with its own
   before/after verification.
3. **Phase 5 (auth)**: the real registration/login/session work — needs `SESSION_SECRET`
   generated and decisions on session storage (connect-mongo) before starting.

Nothing above is blocked on missing credentials — Resend/Cloudinary/Render stay deferred
exactly as decided. Docker is the one open item needing your action (starting the
daemon) rather than a decision.
