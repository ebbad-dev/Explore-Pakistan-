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

**Docker Compose** for local MongoDB dev (`docker-compose.yml`, named volume,
host-only port binding) — see Docker verification section below for full end-to-end
results now that Docker Desktop is available.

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

## Docker verification ✅ complete (real Docker Desktop, not mongodb-memory-server)

Ran against the actual `docker-compose.yml` with Docker Desktop's daemon up. No
destructive action taken — the named volume `explore_pakistan_mongo_data` was never
deleted at any point.

1. **Config valid** — `docker compose config` resolves cleanly (image `mongo:8`, named
   volume, host-only `127.0.0.1:27017` port binding, no errors).
2. **Container starts** — `docker compose up -d` pulled `mongo:8` and started
   `explore-pakistan-mongo-dev`; `mongod startup complete` in logs, listening on
   `0.0.0.0:27017` inside the container.
3. **Health check works** — the compose file had no `healthcheck:` stanza yet, so one
   was added (`mongosh --eval "db.runCommand({ping:1}).ok"`, 10s interval, 5 retries,
   10s start period). `docker inspect` reports `starting` → `healthy` within ~8s of
   container start.
4. **Reachable at the configured dev URI** — `mongodb://127.0.0.1:27017/explore_pakistan_dev`
   reached successfully both via `mongosh` from inside the container and via a real
   Mongoose connection **from the host** (`readyState: 1`).
5. **Named volume persists across restarts** — inserted a marker document, then verified
   it survived two different kinds of restart: (a) `docker compose restart mongo`
   (same container, process restart) and (b) a full `docker compose down` + `up -d`
   (container removed and recreated, volume untouched) — marker document present and
   countable after both. Test marker collection dropped afterward; no seeded data existed
   yet at this point so nothing else was at risk.
6. **Mongoose connects successfully** — confirmed in step 4, and again implicitly via the
   seed script and the real server process below.
7. **Seed script executes for real** — ran `node src/scripts/seed.js` with
   `MONGODB_URI=mongodb://127.0.0.1:27017/explore_pakistan_dev` (not mongodb-memory-server)
   from `server/`: `{"inserted":16,"updated":0,"unchanged":0}` destinations,
   `{"inserted":11,"updated":0,"unchanged":0}` packages, verification against source
   passed (every field round-tripped exactly).
8. **Seed script is idempotent against real Docker Mongo** — ran it a second time:
   `{"inserted":0,"updated":0,"unchanged":16}` destinations,
   `{"inserted":0,"updated":0,"unchanged":11}` packages. No duplicates, verification
   passed again.
9. **Health endpoints behave correctly** — started the real server
   (`MONGODB_URI=... node src/server.js`) against the Docker-backed Mongo:
   `/api/v1/health/live` → `200` the entire time (liveness never depends on the DB).
   `/api/v1/health/ready` → `200 {"data":{"db":"connected"}}` with Mongo up.
10. **Readiness correctly reports 503 when MongoDB is unavailable** —
    `docker compose stop mongo` (container stopped, volume untouched) while the server
    kept running: `/api/v1/health/ready` → `503 {"success":false,"message":"Database not
    connected","errors":[{"db":"disconnected"}]}`. `docker compose start mongo` brought it
    back; Mongoose's driver auto-reconnected within a few seconds and `/health/ready`
    returned to `200` without restarting the server process.

All 26 server tests re-run after this and still pass. Test server process and temporary
verification script were stopped/removed; no leftover processes or files.

**File changed:** `docker-compose.yml` — added the `healthcheck:` stanza (item 3 above);
no other change to the service, ports, environment, or volume definition.

## Phase 3 — API contract verification ✅ complete

Extended `server/tests/destinations.api.test.js` and `packages.api.test.js` with the
full checklist: csv multi-value enum filters (`region=sindh,punjab`), season/difficulty
filters, text search via `q` (including the unmatched-query → empty-list case, not an
error), `sort=featured` ordering, limit-above-maximum rejection (400), one bad value
inside an otherwise-valid csv list (400), package `minDays`/`maxDays` duration-range
filters, package title search, an unmatched destination filter returning an empty list
rather than an error, and explicit envelope-shape assertions (`success`/`message`/`data`
on success, `success`/`message`/`errors` on failure) on both resources. All pass against
the existing controllers/validation as written — no bugs in the filter/sort/pagination
logic itself.

**Real bug found and fixed**: DB-failure behavior was not previously tested. Added
`server/tests/db-failure.test.js`, which kills the DB connection mid-test (not a graceful
disconnect) and checks the API's actual response. Found that with no
`serverSelectionTimeoutMS` set, a request made while Mongo is unreachable hung for the
MongoDB driver's default **30-second** server-selection timeout before returning its 500
— a real production risk (a brief DB blip would hang every in-flight request for 30s
instead of failing fast). Fixed by setting `serverSelectionTimeoutMS: 5000` on both
`server.js`'s and `seed.js`'s `mongoose.connect()` calls; confirmed the same scenario now
fails in ~5s with the same `{success:false}` envelope. `/health/ready` correctly reports
503 once the outage is detected; `/health/live` stays 200 throughout (liveness never
depends on the DB, by design).

**Slug compatibility confirmed**: the seed script maps the frontend's
`DESTINATIONS[].id` directly to `Destination.slug` (e.g. `'hunza' → 'hunza'`), and the
spot-check tests confirm this round-trips exactly — existing `/destinations/:id` URLs
will keep working unchanged once Phase 4 points them at the API.

47/47 server tests passing (was 26).

## Phase 4 — Frontend wired to real APIs ✅ complete

Added a centralized API service layer under `src/services/api/`:

- `client.js` — fetch wrapper around the backend's envelope; `fetchAllPages()` walks a
  paginated list endpoint to completion.
- `normalize.js` — maps each API document back to the exact shape
  `src/data/destinations.js`/`packages.js` used to hard-code (the precise inverse of
  `seed.js`'s `toDestinationDoc`/`toPackageDoc`).
- `destinations.js` / `packages.js` — typed fetch-all functions.
- `hydrateAppData.js` — fetches both, then replaces the `DESTINATIONS`/`TOUR_PACKAGES`
  arrays' **contents in place**. Both are plain exported arrays that every consumer
  (`domain.js`'s `getDestination`/`getPackage`/`packagesFor`, `ExplorePage`'s filtering,
  the concierge, trip planner, comparison, passport, etc. — around 15 call sites in
  total) already holds a reference to, so mutating contents makes the API the one live
  data source everywhere at once, without threading fetched data through every call site
  or creating a second, divergent copy of the data. The static files are unchanged and
  remain the pre-hydration fallback shape, per the instruction not to delete them yet.

`main.jsx` gained `AppDataGate`, which calls `hydrateAppData()` once on mount and gates
every route behind it: a loading state while fetching, a full error state with a working
**Retry** button on failure, and the real routes only once data is confirmed loaded. The
existing header/nav (`Layout`) renders throughout, so the app shell never disappears.
**No changes were needed to `ExplorePage`, `DestinationPage`, or `PackagesPage`
themselves** — they already read `DESTINATIONS`/`TOUR_PACKAGES` at render time, so once
hydration populates those arrays, every existing filter, sort, URL-synced search/filter,
and pagination behavior keeps working completely unchanged (verified by the unmodified
`routing.test.jsx` and `domain.test.js` suites still passing against the new data path).

**Verified against the real Docker-backed API**, not just mocks: a one-off live
integration run (`fetchAllDestinations`/`fetchAllPackages`/`hydrateAppData` against the
running server) confirmed all 16 destinations and 11 packages round-trip correctly,
spot-checked against Hunza/tt-hunza, then removed — permanent unit coverage
(`client.test.js`, `normalize.test.js`, `hydrateAppData.test.js`) uses mocked `fetch` so
the suite doesn't depend on a live server. 125/125 frontend tests passing (was 111).

No authentication was introduced on `/api/v1/destinations` or `/api/v1/packages` — both
remain fully public, per the explicit constraint.

## Task D — Full regression pass ✅ complete

Ran with the real stack up (Docker MongoDB, Express API on :4000, Vite build) rather than
assuming prior results still held:

- **172/172 automated tests passing**: 125 frontend (Vitest/RTL/jsdom) + 47 server
  (Vitest/Supertest/mongodb-memory-server).
- **Frontend production build**: `npm run build` succeeds, 1958 modules transformed, no
  warnings beyond Vite's standard chunk-size notice.
- **Live API smoke test** against the real Docker-backed database: `GET /destinations`
  and `GET /packages` both return the full 16/11 counts; `GET /destinations/hunza` and
  `GET /packages/tt-hunza` return correct data; an unknown slug returns `404`.
- **API-failure resilience, verified live (not just the mocked unit tests)**: stopped the
  real Mongo container while the real server was running — `GET /destinations` returned
  `500` with the consistent envelope in ~5.1s (confirming the Phase 3 fix holds under a
  real outage, not just the in-memory test double), `/health/ready` returned `503`,
  restarting the container brought `/health/ready` back to `200` without restarting the
  server process.
- **Routes, images, Google Maps, URL sharing, refresh/direct navigation**: covered by the
  existing `routing.test.jsx` suite (all 20 routes + 404, URL-synced `/explore` filters,
  `history.back()/forward()`, dynamic `/destinations/:id` routing) which required no
  changes for Phase 4 and still passes in full — these behaviors were not touched by this
  phase's changes and carry no new regression risk.
- **What was not checked**: there is no browser-automation tool available in this
  environment, so no pixel-level/visual check was done in an actual rendered browser;
  verification above is via the real HTTP/API layer and the jsdom-based component test
  suite, which does exercise real component rendering, routing and the real fetch/
  normalize code path (with a mocked network boundary) but not actual browser paint,
  Google Maps script loading, or manual click-through QA. Flagging this explicitly rather
  than assuming it's equivalent to in-browser testing.

## Task E — Data-integrity verification ✅ complete

Ran directly against the seeded, Docker-backed MongoDB (not re-derived from memory):

- Source counts: **16 destinations, 11 packages** (confirmed against the actual
  `src/data/*.js` files, matching the corrected count in `docs/PROJECT_AUDIT.md`).
- Seeded counts match exactly: 16/16 destinations, 11/11 packages.
- Published counts match exactly: all 16 destinations and all 11 packages have
  `isPublished: true`.
- Unique slugs: no duplicates in either collection.
- Required fields: every destination has a `name`, a valid region (one of the 7 taxonomy
  regions), valid `coordinates` within range, and at least one category.
- Package integrity: every package has a `priceAmount > 0`, an `https://` operator
  `sourceUrl`, and at least one `destinationSlugs` entry — and every one of those
  destination slugs resolves to a real, seeded destination (no dangling references).
- Image references: **94 image references** across all destinations, every one pointing
  to a file that actually exists on disk under `public/`.

No missing or fabricated records found; no prices or data were invented at any point in
this engagement.

## Outstanding issues / known limitations

- No browser-automation tool is available in this environment — see Task D's note above.
  A manual click-through in an actual browser (images loading, Google Maps rendering,
  responsive layout) has not been done as part of this phase and is recommended before
  considering Phase 4 fully production-verified end to end.
- The destination/package list endpoints don't yet support the full range of filters the
  frontend's client-side `filterDestinations` supports (budget tier, styles, companions,
  hidden-gem, duration range) — not a blocker, since Phase 4 intentionally fetches the
  full dataset once and reuses the existing, already-verified client-side filter/sort
  logic unchanged, rather than pushing filtering to the API. Worth revisiting only if the
  dataset grows large enough that fetching everything up front stops being reasonable.
- `docker-compose.yml`'s healthcheck was added during this engagement (none existed
  before) — confirmed working, but this is a new addition rather than something that was
  merely verified, worth knowing if anyone else was relying on its prior absence.

## Next milestone: Phase 5 (Authentication) — now unblocked

Phase 3 and Phase 4 are both verified per the explicit gate in the current authorization,
so Phase 5 (registration/login/session) can begin next. It still needs `SESSION_SECRET`
generated and a decision on session storage (`connect-mongo` against the now-verified
MongoDB is the natural choice) before starting. Resend/Cloudinary/Render remain deferred
exactly as previously decided — nothing above is blocked on missing credentials.

No deployment or push to a remote has been performed; all work in this phase is local,
committed in the logical, independently-reviewable commits listed above.
