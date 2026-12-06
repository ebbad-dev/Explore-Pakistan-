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

## Phase 5 — Production-quality authentication and user management ✅ complete

Nine independently-committed, independently-tested milestones (`b541437` → `2089d55`).
Each one ran its own and the full test suite before being committed — no milestone was
committed on an assumption that an earlier one still passed.

- **Milestone A — User model and auth architecture** (`b541437`): `User` schema (name,
  normalized/unique email, Argon2id `passwordHash` with `select: false`, role,
  accountStatus, emailVerified, profile subdocument, verification/reset token hash+expiry
  fields, `passwordChangedAt`), `PROTECTED_FIELDS` export, `toJSON`/`toObject` transform
  stripping every sensitive field. `SESSION_SECRET` hardened to a required startup value
  (previously defaulted to `''`). Inspected and documented the pre-existing fake
  localStorage "auth" in `docs/AUTHENTICATION.md` before writing any new code, per the
  brief's explicit requirement. 7 new tests (54 total).
- **Milestone B — Session infrastructure** (`698a0cf`): `express-session` +
  `connect-mongo`, MongoDB-backed, `httpOnly`/`secure`-in-prod/`SameSite=Lax` cookie,
  7-day rolling expiry; throws at startup if production has no `MONGODB_URI` rather than
  silently using an in-memory store; falls back to in-memory (with a warning) only in
  non-production with no database configured, mirroring the app's existing degraded-mode
  pattern. 3 new tests (57 total).
- **Milestone C — Registration and login with CSRF** (`feab332`): `csrf-csrf`
  double-submit protection (session-bound), `cookie-parser` added (a real missing
  dependency, caught by a failing test, not assumed). Registration hashes with Argon2id
  and sends a verification email; does not sign the user in. Login verifies the password
  even for a nonexistent account (dummy Argon2 hash) so response timing can't reveal
  whether an email is registered, regenerates the session id on success (fixation
  defense), and returns identical `401` for "no such account" and "wrong password". 16
  new tests (73 total).
- **Milestone D — Logout and current-user restoration** (`4b671c9`): `GET /auth/me`,
  idempotent `POST /auth/logout`, `authenticate`/`authorize` middleware. Found and fixed a
  real bug here: the original `logout` handler's `req.session.destroy()` callback threw
  outside the Promise chain `asyncHandler` watches, which would have crashed the process
  unhandled on a destroy error rather than returning a clean `500` — fixed with a
  Promise-wrapped `destroySession()`. 9 new tests (82 total).
- **Milestone E — Email verification** (`47f6164`): random-token-hash-not-plaintext
  pattern (`crypto.randomBytes` + SHA-256, not Argon2 — the secret is already
  attacker-must-possess-it high-entropy, unlike a human password), 24-hour expiry,
  single-use (cleared on success), identical generic response for resend-verification
  regardless of whether the account exists or is already verified. Login on an unverified
  account returns a structured `errors: [{ code: 'email_not_verified' }]`. 9 new tests
  (91 total).
- **Milestone F — Password recovery, change password, rate limiting** (`99d51e2`):
  forgot/reset-password (1-hour token expiry — shorter than verification's 24 hours, since
  a leaked reset link is a full account takeover), authenticated change-password, and the
  `passwordChangedAt` + session `issuedAt` mechanism that invalidates sessions after a
  credential change without needing to query/purge `connect-mongo`'s session collection by
  user id. Per-route rate limiters, disabled under `NODE_ENV=test` with a separate
  dedicated test proving the real (non-skipped) limiter configuration actually throttles.
  Found and fixed a real bug: `/forgot-password` and `/resend-verification` originally
  shared one rate-limiter instance, so exhausting one silently throttled the other. 12 new
  tests (103 total, confirmed stable across repeated full-suite reruns).
- **Milestone G — Profile management** (`f71cc9c`): `GET`/`PATCH /users/me`, `.strict()`
  Zod schemas at both the top level and the nested `profile` object (an unknown field,
  including any protected one, is rejected with `400` rather than silently dropped), and
  the controller still builds the Mongo update field-by-field from an explicit allowlist
  regardless, so there's no path from client input to a protected field even if the schema
  were loosened by mistake later. 9 new tests (112 total).
- **Milestone H — Admin bootstrap and authorization** (`08a0237`): `node
  src/scripts/createAdmin.js` — the only way to create an admin account, no public
  endpoint exists for it; masks the password at the terminal, validates before touching
  the database, rejects a duplicate email (pre-check + duplicate-key-error fallback).
  `GET /api/v1/users` (admin-only) is the first real HTTP route protected by `authorize()`,
  not just its own isolated unit tests. 15 new tests (124 total).
- **Milestone I — Frontend integration** (`2089d55`): replaced the fake, localStorage-only
  `AuthForms`/`AccountPage` with real calls to every endpoint above. `profile` (the shape
  most of the UI already read) is now a derived, read-only view over a real `authUser`
  restored on load via `GET /auth/me` — nothing but the pre-existing, local-only
  membership simulation is still read from `localStorage`. New `/verify-email` and
  `/reset-password` routes for the backend's emailed links. Visual design preserved;
  `AppDataGate` extended to also wait on the session-restore check so routes never render
  against a still-unresolved "signed in?". 135 frontend tests passing (was ~125 before this
  milestone's new `auth.js`/`auth.test.js`).

### Full regression and real-network verification

- **124/124 server tests, 135/135 frontend tests, production build succeeds** (all
  re-confirmed after milestone I, not assumed from earlier runs).
- **Real end-to-end HTTP smoke test** against a locally running server (not the mocked
  test suite) — `curl` acting as the browser, with an explicit `Origin: http://localhost:
  5173` header and a cookie jar, covering: CORS allows the configured origin with
  credentials; `GET /auth/csrf-token` issues a session + CSRF cookie; register succeeds;
  login on the (deliberately, directly-in-the-database) unverified account returns the
  exact `email_not_verified` structured error the frontend checks for; after marking the
  account verified, login succeeds and sets `ep.sid` (`httpOnly`, `SameSite=Lax`); `/auth/
  me` returns the user; a login attempt with no `x-csrf-token` header is rejected
  (`"invalid csrf token"`); `PATCH /users/me` and `PATCH /auth/change-password` both
  succeed and the session stays valid afterward (confirming the `issuedAt` refresh);
  logout clears the session; `/auth/me` then correctly returns `401`. The smoke-test
  account was deleted from the dev database afterward.
- **What was not checked**: no browser-automation tool is available in this environment
  (same limitation noted in Phase 4), so there is no pixel-level/visual, real-mailbox, or
  manual-click-through verification of the email links actually landing in an inbox and
  being clicked — the token/link mechanics themselves are covered by both the automated
  test suite and the real-HTTP smoke test above, just not via an actual email client.

### Documentation

`docs/AUTHENTICATION.md` extended with the full implementation (session lifecycle, cookie
config, CSRF mechanics, password hashing, verification/recovery flows, environment
variables, admin-account creation, local-dev instructions, production email
configuration, and an honest "known limitations" section). New: `docs/SECURITY.md`
(CORS/CSRF/rate-limiting/enumeration-defense/secrets-handling, cross-referenced rather than
duplicated from AUTHENTICATION.md), `docs/DATABASE_SCHEMA.md` (all three collections),
`docs/API_DOCUMENTATION.md` (every endpoint, request/response shapes, auth/CSRF/rate-limit
requirements per route). `server/.env.example` already documented every Phase 5 variable
from earlier work in this engagement — re-checked, nothing was missing.

### Known limitations carried forward (see `docs/SECURITY.md` for the full list)

No account lockout beyond per-IP rate limiting, no MFA, no email-change flow, no real
account-deletion endpoint, a disallowed CORS origin returns `500` instead of a clean `4xx`
(pre-existing, not a security hole — no CORS headers are sent either way), and production's
cookie/domain arrangement (Netlify + Render are different registrable domains) is still an
open deployment decision, not resolved by this phase.

No deployment or push to a remote has been performed; all Phase 5 work is local, committed
in the nine logical, independently-reviewable commits listed above.

## Phase 6 — Persistent trips and favourites ✅ complete

Ten independently-committed milestones: `4c7e51e` → `a490d59` for A–G, `8ac358b` for H,
and I below for the documentation/completion report. This phase
migrates the existing localStorage-only trip planner and favourites into real,
authenticated, database-backed persistence — explicitly a migration, not a redesign: the
existing trip-planner UI, itinerary structure, drag-free reorder-by-button interaction,
and budget-calculation logic were preserved untouched; only where the data lives changed.

- **Milestone A — Repository audit** (`4c7e51e`): `docs/PHASE_6_AUDIT.md` documents the
  exact pre-existing local trip/favourite shapes, storage keys, and user flows before any
  code was written, per the brief's explicit Phase Zero requirement. Notably corrects the
  brief's own assumption that drag-and-drop existed — reordering has always been up/down
  buttons plus a day-reassignment `<select>`, which Phase 6 preserves rather than
  replacing with real drag-and-drop. Also documents that `destinationId` in the local trip
  shape has always held a destination *slug*, so no slug→id translation table was needed,
  only an ObjectId lookup at the API boundary.
- **Milestone B — Trip and Favorite Mongoose models** (`3508e14`): `Trip` (client-controlled
  string ids on day/stop subdocuments — `_id: false` — so the server shape can be
  translated back to the frontend's existing local shape without inventing new ids;
  denormalized `destinationName`/`destinationSlug` snapshots per stop so a historical
  itinerary stays meaningful if a destination is later edited/unpublished; a partial
  unique index on `{userId, sourceLocalId}` that only applies to imported trips) and
  `Favorite` (unique compound index on `{userId, destinationId}`). 12 new tests.
- **Milestone C — Trip API** (`2f601b8`): `GET/POST /trips`, `GET/PATCH/DELETE /trips/:id`,
  `POST /trips/:id/duplicate`. Every lookup is scoped to `{_id, userId: req.user._id}` and
  returns an identical 404 whether the trip doesn't exist or belongs to another account —
  never a 403, so a trip id never confirms whose account it belongs to. `userId` is never
  read from the request body (`.strict()` Zod schemas reject it outright, verified by a
  dedicated test). Day/stop destination slugs are resolved against the real `Destination`
  collection with one batched query, never one query per stop. 19 new tests.
- **Milestone D — Favorites API** (`df24a37`): `GET /favorites`, `POST/DELETE
  /favorites/:destinationSlug`. Adding an already-favourited destination is idempotent
  (duplicate-key races are caught and treated as success, verified with a concurrent
  `Promise.all` test); removing a non-existent favourite is a no-op, never an error.
  13 new tests.
- **Milestone E — Frontend trip integration** (`9a082b2`): a small adapter layer
  (`src/services/api/trips.js`, `favorites.js`, `csrf.js`) translates between the
  server's field names and the frontend's long-standing local trip shape, so none of the
  existing trip-planner UI (`TripList`, `TripEditor`, `AddStopDialog`, `domain.js`'s
  `tripBudget`/`tripDestinationIds`) needed to change. `AppProvider` now fetches real
  trips/favourites once a session is confirmed and branches every action (create, update,
  delete, duplicate, toggle favourite) on signed-in state: guests keep the exact
  localStorage behaviour; signed-in users get optimistic updates, a short debounce on
  `updateTrip` so rapid edits don't PATCH per keystroke, and rollback-with-toast on
  failure. `createTrip`/`duplicateTrip`/`deleteTrip` became `async` so the ~5 call sites
  that use their result can wait for real persistence before treating a save as
  successful. 14 new service-layer tests.
- **Milestone F — Frontend favourite integration** (`cc9d23e`): verified every favourite
  button and the Saved page already read `favorites`/called `toggleFavorite` from the
  shared `AppProvider` context, so milestone E's changes already wired them to the
  backend with no separate call sites to update; added a loading state to the Saved
  page's favourites section matching the trip planner's equivalent state.
- **Milestone G — Guest data migration** (`53a6b9f`, `a490d59`) — marked critical by the
  brief. Backend: `POST /trips/import` tags each imported trip with its local id as
  `sourceLocalId`; because that's uniquely indexed per user, re-running an import —
  including two concurrent import requests for the same local trip — reports it as
  already-imported instead of creating a duplicate (8 new tests covering exactly this,
  plus per-item partial-batch failure so one bad local trip never aborts the rest).
  Favourites import deliberately reuses the existing idempotent `POST /favorites/:slug`
  per slug rather than adding a new endpoint. Frontend: a one-time `GuestImportDialog`,
  offered only to a signed-in user who still has local trips/favourites on this device,
  never automatic and never repeated once the user chooses import or skip (tracked by a
  persisted `guestImportHandled` flag). Only the local items the server actually now has
  a record of are cleared — anything that failed (e.g. a destination that no longer
  exists) keeps its original local copy and is reported in the completion summary.
  3 new tests cover the full offer → import → clear flow, the skip path, and the
  no-local-data case.
- **Milestone H — Security, regression, and real-database verification** (this entry):
  see below.

### Milestone H in detail

- **176/176 server tests, 153/153 frontend tests, production build succeeds** — the full
  suite, re-run after every milestone above, not assumed from an earlier run. (One
  Vitest worker-pool crash was observed twice during full-suite runs, on two different,
  unrelated test files each time — a `vitest-pool` fork-exit issue, not a test failure;
  both files pass cleanly every time they're run in isolation or as part of a clean run,
  confirming it's a pre-existing resource flake in the local test runner, not a Phase 6
  regression.)
- **Cross-user security, confirmed by both the automated suite and a real end-to-end
  check** (see below): an authenticated user cannot read, update, delete, or duplicate
  another user's trip (uniform 404, never 403 — no enumeration signal); cannot remove
  another user's favourite; cannot inject a different `userId` via any request body
  (`.strict()` schemas reject the extra field outright, `400`, verified both at the
  schema layer and with a dedicated "ownership always comes from the session" test);
  every trip/favourite route rejects an unauthenticated request with `401`; CSRF is
  required on every state-changing route (verified per-route); malformed Mongo ids are
  rejected with `400` before ever reaching a query.
- **Real Docker-backed MongoDB verification** (not just the mocked/ephemeral test
  database `trips.api.test.js`/`favorites.api.test.js` use) — run against the actual dev
  MongoDB container (`explore-pakistan-mongo-dev`, the same one `docker-compose.yml`
  defines) via a live Express instance and `curl` acting as the client, with the dev
  database's existing seeded destination data:
  - Registered and verified a real user, created a real trip (with a real resolved
    destination stop), and added a real favourite — both persisted via `POST`.
  - Started a second, completely independent Express process/Mongoose connection against
    the same database (equivalent to restarting the server) and confirmed both the trip
    and the favourite were retrievable through it, unchanged — proof of real persistence,
    not an in-memory artifact of the original process.
  - Registered a second real user and confirmed their trip/favourite lists were empty,
    that a direct `GET`/`DELETE` of the first user's real trip id returned `404` ("Trip
    not found"), and that the first user's trip survived that attempt untouched.
  - Confirmed unauthenticated requests to both `/trips` and `/favorites` return `401`
    against the real server.
  - Cleaned up afterward: the real trip and favourite were deleted via the API, and both
    verification-only user accounts were removed directly from the dev database. No
    seed/destination data or persistent volume was touched or deleted.

### Milestone I — Documentation and completion report

New `docs/TRIPS_AND_FAVORITES.md` (the feature-level overview: architecture, the
guest/signed-in behavioral split, why three functions became `async`, the guest-import
mechanics, budget handling, and a pointer to every relevant test file). Updated `docs/
API_DOCUMENTATION.md` (`/trips`, `/favorites` route tables and bodies), `docs/
DATABASE_SCHEMA.md` (`trips`, `favorites` collection reference), `docs/SECURITY.md`
(resource-ownership and duplicate-safety-under-concurrency sections, plus the
membership-limit known-limitation). This document.

### Phase 6 acceptance criteria (per the brief's §17)

| # | Criterion | Status |
|---|---|---|
| 1 | Authenticated users can create trips | ✅ `POST /trips`, `trips.api.test.js` |
| 2 | Trips are saved in MongoDB | ✅ real-DB verified, milestone H |
| 3 | Users can retrieve, edit, and delete their trips | ✅ `GET/PATCH/DELETE /trips/:id` |
| 4 | Trips support multiple itinerary days | ✅ `days` array, up to 60 |
| 5 | Reordering (day-reassignment select + up/down move, this app's actual interaction — see the audit's correction) persists | ✅ via `updateTrip` → debounced `PATCH` |
| 6 | Budget estimates persist across sessions | ✅ `costs`/`packages` round-trip unchanged |
| 7 | Users can save destinations as favourites | ✅ `POST /favorites/:slug` |
| 8 | Favourites are unique per user+destination | ✅ real unique index, concurrency-tested |
| 9 | Favourites persist across devices | ✅ server-backed, re-fetched on every sign-in |
| 10 | Anonymous/local trip and favourite data can be safely migrated | ✅ `GuestImportDialog` + `POST /trips/import` |
| 11 | Import operations are retry-safe (no duplication on repeat) | ✅ `sourceLocalId` partial unique index, concurrent-request test |
| 12 | Users cannot access another user's trips or favourites | ✅ uniform 404, real-DB cross-user test |
| 13 | Existing public destination/package browsing still works | ✅ untouched, full regression green |
| 14 | Existing trip-planner UI/functionality is preserved, not redesigned | ✅ adapter-layer architecture, zero UI component changes |
| 15 | Backend tests pass | ✅ 176/176 |
| 16 | Frontend tests pass | ✅ 153/153 |
| 17 | Production build succeeds | ✅ `npm run build` |
| 18 | Actual MongoDB persistence is verified, not just mocked | ✅ milestone H's live-server run |
| 19 | Documentation is updated | ✅ this commit |
| 20 | No deployment, no push, no deleted persistent volume, Phase 7 not started | ✅ all local work only |

### Known limitations (Phase 6)

- Membership/plan trip-count limits (Explorer: 3, Plus/Trailblazer: unlimited) remain a
  frontend-only, unauthenticated simulation, unchanged from before this phase — Phase 6's
  brief did not ask to make membership itself real, so a signed-in user's trip count is
  not enforced server-side.
- Collections, comparison, visited/passport, recently-viewed, story bookmarks, packing
  list, and membership were explicitly out of scope for this phase (see `docs/
  PHASE_6_AUDIT.md`'s "what Phase 6 will not touch" section) and remain local-only.
- `Trip.status` (`active`/`archived`) exists on the model for forward-compatibility but
  has no frontend UI yet; `DELETE /trips/:id` performs a real hard delete, not a soft
  archive.
- The guest-import summary dialog is a single flat pass — a local trip whose destination
  was removed from the catalogue is reported as failed and left in local storage.
  **Fixed as a Phase 7 maintenance item (§17 of the Phase 7 brief)** — see that phase's
  entry below and `docs/TRIPS_AND_FAVORITES.md`'s "Retrying a partial failure": the
  account page now offers a manual retry whenever a prior attempt left something
  unimported, without ever reopening the automatic one-time prompt.

No deployment or push to a remote has been performed; all Phase 6 work is local, committed
in the ten logical, independently-reviewable commits listed above. No persistent database
volume was deleted at any point. Phase 7 has not been started, per the brief's explicit
instruction.

## Phase 7 — Admin dashboard and content management system (in progress)

Builds a real, server-enforced administrative area (`/admin`) on top of Phases 0–6 without
rebuilding or redesigning the public site. Every admin API requires
`authenticate` + `authorize('admin')`; the frontend route guard is UX only, documented as
such everywhere it appears.

- **Milestone A — Repository audit** (`94472c2`): `docs/PHASE_7_AUDIT.md`. Confirms
  `authenticate`/`authorize('admin')` already exist and are already exercised by
  `GET /api/v1/users`; `createAdmin.js` remains the only admin-creation path, unchanged.
  Establishes — by inspecting `src/data/stories.js` and the existing Stories page, not by
  assuming the brief's suggested fields were sufficient — that stories are purely
  editorial (no author/journal concept anywhere) and have no stored cover image today; the
  frontend derives one at render time via `storyImage()`/`STORY_IMAGE_HINTS` in
  `main.jsx`, which the Milestone B migration script ports server-side.
- **Milestone B — Story model/migration/APIs, AuditLog, dashboard** (`f15398b`): `Story`
  model and public `GET /stories`, `GET /stories/:slug`; `AuditLog` model and
  `recordAuditLog()` service (built now, ahead of the brief's suggested order, because
  every other admin mutation milestone needs it — a documented, deliberate reorder);
  `GET /api/v1/admin/dashboard` with real aggregate counts (users/destinations/
  packages/stories, active/suspended, published/unpublished) and `GET
  /api/v1/admin/audit-logs`; `scripts/migrateStories.js`, an idempotent migration for the
  existing nine stories (shape-comparison `isUnchanged()` check mirroring `seed.js`'s
  existing convention, so reruns correctly report unchanged vs. updated). 25 new tests.
- **Milestone C — Destination admin APIs** (`a1c2ea3`): `GET/POST /admin/destinations`,
  `GET/PATCH/DELETE /admin/destinations/:id`. Explicit field allowlist (never
  `$set: req.body`); duplicate-slug `E11000` surfaced as 400, not 500; publish/unpublish
  transitions logged as a distinct audit action from an ordinary update; hard delete
  refused with 409 when any trip stop or favourite still references the destination
  (prefer unpublishing over breaking historical data). 12 new tests.
- **Milestone D — Tour package admin APIs** (`e362dbe`): `GET/POST /admin/packages`,
  `GET/PATCH/DELETE /admin/packages/:id`. Operator `sourceUrl` must be a real `https://`
  link (never fabricated); `bookingMode` is excluded from the admin field allowlist
  entirely, so it can never be set to anything but the model's locked `'inquiry-only'`
  value — no path to fake instant booking exists, not even an unvalidated one; price
  changes are logged as a distinct `package.price-change` audit action; hard delete
  refused with 409 while any trip still references the package by slug. 10 new tests.
- **Milestone E — Admin dashboard and destination/package frontend** (this entry): a new
  `src/admin/` area — `AdminApp.jsx` (its own `<Routes>`, matched against the full
  pathname since it's rendered directly by `main.jsx`'s `AppShell` rather than nested
  under a React Router `<Route>`), a `RequireAdmin` guard (UX only — every API call is
  independently rejected server-side), `AdminLayout.jsx` (sidebar/topbar, fully separate
  from the public `<Layout>`, which the admin area never mounts), and its own toast store
  (`useToasts.js` — intentionally not sharing state with the public site's `notify`/
  `toasts`, which live in `AppProvider` and render via a `<ToastRegion>` the admin area
  never mounts). Reusable `DataTable`, `Pagination`, `StatusBadge`, `ConfirmDialog`, and
  form-field components. `DashboardPage` renders the real aggregate counts and recent
  activity from Milestone B's dashboard endpoint. `DestinationsPage`/`PackagesPage` give
  search, filtering, pagination, publish/unpublish, and delete (with the server's 409
  reference-check surfaced in the confirmation dialog, not swallowed).
  `DestinationFormPage`/`PackageFormPage` cover every field from their respective models,
  including the image list, taxonomy checkboxes, and (for packages) a read-only
  "Inquiry only" booking-mode notice. `main.jsx` was restructured minimally: `App()` now
  renders a new `AppShell` that branches on `pathname.startsWith('/admin')` between the
  existing public `<Routes>` (every one of its original `<Route>` elements kept exactly
  as they were, just moved into `AppShell`) and `<AdminApp profile={profile} />`; `useApp`
  was exported so `AppShell` could read `profile` to pass down (the admin area never
  touches `AppContext` directly, by design — see above). Full regression: 223/223 server
  tests, 153/153 frontend tests (run with `--pool=forks`; the `threads` pool crashes in
  this sandbox for every test file, including ones untouched by this phase — a pre-
  existing environment issue, not a regression).
- **Milestone F — Story admin frontend** (this entry): `StoriesPage.jsx` (search, category
  and publication filters, pagination, publish/unpublish, delete) and `StoryFormPage.jsx`
  (slug/title/category/author, related destination slugs, dek, pull quote, a repeatable
  section editor — add/remove heading+body pairs, mirroring the model's actual
  `sections[]` shape rather than a single free-text body — and a cover-image URL/alt
  pair). Added to `AdminApp`'s routes and `AdminLayout`'s sidebar nav alongside
  Destinations/Packages. No backend changes — Milestone B already shipped the story admin
  APIs this consumes. Full regression: 223/223 server tests, 153/153 frontend tests,
  production build verified.
- **Milestone G — User management** (this entry): extended the existing admin-only
  `listUsers` (now accepting `q`/`role`/`accountStatus` filters) and added `getUser` and
  `updateUserStatus` to `user.controller.js`, routed from both the pre-existing
  `GET /api/v1/users` and the brief's specified `/api/v1/admin/users`,
  `/api/v1/admin/users/:id`, `PATCH /api/v1/admin/users/:id/status` — the same functions,
  not duplicated logic, just mounted under both routers. `updateUserStatusSchema` is
  `.strict()` and accepts only `accountStatus`, so there is no field an attacker could add
  to also change a role through this path. `updateUserStatus` additionally, server-side:
  rejects (400) an administrator trying to change their own account's status; rejects
  (403) any attempt to suspend or reactivate another administrator through this
  traveler-management action; records the acting administrator via the existing
  `recordAuditLog`, logging `user.suspend`/`user.reactivate` as distinct actions. Confirmed
  (by test) that a suspended account is rejected by the pre-existing `authenticate`
  middleware on its very next request — no new enforcement needed there. 9 new backend
  tests. Frontend: `UsersPage.jsx` (search, role/status filters, pagination, a
  suspend/reactivate confirmation dialog that hides the action entirely for admin rows and
  for the signed-in admin's own row) and `UserDetailPage.jsx` (full account detail —
  verification status, join date, profile fields — with the same guarded suspend/
  reactivate action). Added to `AdminApp`'s routes, `AdminLayout`'s sidebar nav, and the
  dashboard's Users stat card now links to it. Full regression: 232/232 server tests,
  153/153 frontend tests, production build verified.
- **Milestone H — Image storage (Cloudinary)** (this entry): a provider abstraction
  (`server/src/services/images/`) mirroring the existing email-provider pattern exactly
  — `getImageProvider()` selects the real Cloudinary provider only when
  `CLOUDINARY_CLOUD_NAME`/`CLOUDINARY_API_KEY`/`CLOUDINARY_API_SECRET` are all set,
  otherwise an "unconfigured" provider that fails every call with a clear `503` rather
  than ever faking a successful upload. `POST /api/v1/admin/images` (multipart,
  `multer` memory storage, 5MB limit) and `DELETE /api/v1/admin/images?publicId=...`
  (query string, not a path param, since Cloudinary public ids contain `/`), both
  admin-only and CSRF-protected. The declared file extension/MIME type is never
  trusted — `file-type`'s magic-byte sniffing checks the actual bytes and rejects
  anything that isn't genuinely JPEG/PNG/WebP, even a text file renamed to `.png`.
  Deletion is refused (409) while any `Destination.images[]` still references the
  `providerPublicId`. Every successful upload/delete is audit-logged; rejected ones are
  not. 10 new backend tests (added `cloudinary`, `multer`, `file-type` as dependencies).
  Frontend: `DestinationFormPage.jsx`'s image rows gained an upload button (alongside
  the existing manual URL field, which keeps working for the local WebP set) that calls
  the new endpoint and fills in `url`/`provider`/`providerPublicId` on success, or shows
  a toast with the real error (including "not configured") on failure — never a fake
  success. `src/services/api/admin.js` gained `uploadImage`/`deleteImage`; `uploadImage`
  is the one admin API call that can't go through the shared JSON `apiFetch` helper
  (multipart `FormData`, not JSON), so it builds its own fetch call following the same
  CSRF-then-mutate sequencing as `mutateWithCsrf`. Documented required env vars in
  `server/.env.example` and `docs/SECURITY.md`. Full regression: 242/242 server tests,
  153/153 frontend tests, production build verified.
- **Milestone I — Audit logs frontend** (this entry): `AuditLogsPage.jsx` — filterable
  by resource type and a free-text `action` match, paginated, listing summary/resource/
  event name/acting administrator/timestamp for every logged administrative action. No
  backend changes — Milestone B already shipped `GET /api/v1/admin/audit-logs`. Added
  to `AdminApp`'s routes and `AdminLayout`'s sidebar nav; the dashboard's "Recent
  administrative activity" panel now links to it. Full regression: 242/242 server
  tests, 153/153 frontend tests, production build verified.
- **§17 maintenance item — guest-import retry** (this entry, separate from the
  milestones above per the brief's explicit instruction to keep this fix in its own
  commit): a new persisted flag, `guestImportHasFailedItems`, is set in `runGuestImport`
  whenever an actual import attempt (not a skip) leaves anything unimported, and cleared
  once a later attempt succeeds completely. The account page's "This device" panel shows
  a "Retry import" button exactly when that flag is set and local data remains; clicking
  it re-runs `runGuestImport`, which by construction only ever resends what's still in
  `localStorage` — everything the server already confirmed was already removed from it
  on the first attempt. The automatic one-time "Bring your saved trips along?" dialog is
  untouched and never reopens on its own: a user who chose "Not now" is still never
  nagged, and now a user whose import partially failed isn't nagged either, only given a
  way to retry when they choose to. New frontend test in `src/guestImport.test.jsx`
  simulates one trip importing and one failing, confirms the failed trip's local record
  survives, drives the retry button, and confirms the retry resends only the
  still-local trip (duplicate prevention intact). Full regression: 154/154 frontend
  tests (153 + 1 new), production build verified. No backend changes.
- **Milestone J — Security, regression testing and documentation** (this entry): final
  pass across the whole phase.
  - **Security test coverage**, cross-checked against the brief's §14 list: anonymous
    rejection (`401`) and traveler rejection (`403`) are tested on every admin route
    across `admin.destinations.test.js`, `admin.packages.test.js`, `stories.api.test.js`,
    `admin.users.test.js`, `admin.images.test.js`; a role/protected-field injection
    attempt is rejected by `.strict()` Zod schemas on every create/update endpoint
    (explicitly tested for destinations, packages, stories and — the one with real
    stakes — `updateUserStatusSchema`, which has no `role` field to inject in the first
    place); self-suspension and cross-admin-suspension are explicitly blocked and
    tested; a suspended account's very next authenticated request is confirmed
    rejected; no test or controller ever returns `passwordHash`/token fields;
    CSRF-required tests exist for every mutating admin route; image upload rejects a
    non-image file by content, not just extension, and image deletion is blocked while
    referenced.
  - **Full regression**: 242/242 server tests, 154/154 frontend tests, production
    build (`npx vite build`) succeeds. The intermittent `vitest` worker-pool crash
    noted throughout this phase's milestones (`threads` pool occasionally fails to
    inject globals into a test file, or a forked worker exits with a Windows-specific
    code on an unrelated file) was reproduced and confirmed, every time, to be an
    environment/worker-pool issue rather than a code regression — clearing
    `node_modules/.vite` and/or re-running resolves it, and the affected file always
    passes cleanly on its own immediately afterward.
  - **Documentation**: created `docs/PHASE_7_AUDIT.md` (milestone A), `docs/
    ADMIN_DASHBOARD.md` (this entry — admin-area overview, access model, business
    rules the UI preserves), `docs/DEPLOYMENT.md` (this entry — new, consolidates every
    environment variable across all phases, intended hosting shape, migration/backup
    guidance, explicitly states no deployment has occurred); updated `docs/
    DATABASE_SCHEMA.md` (this entry — added `stories` and `auditlogs` collections),
    `docs/API_DOCUMENTATION.md` (this entry — added `/stories` and the full `/admin`
    endpoint table), `docs/SECURITY.md` (milestone H — added the "Admin dashboard and
    content management" section), and this file throughout every milestone.
  - Existing public site, existing tests, and the Phase 6 trip/favourite flows were not
    touched by anything in this phase except the §17 maintenance fix recorded
    separately above, in its own commit, per the brief's explicit instruction.

### Phase 7 completion summary

All ten Phase 7 commits (`94472c2` milestone A through `f2c25ee` milestone I, plus this
entry's documentation-only commit for milestone J) plus the separately-committed Phase
6.1 maintenance fix (`d36fb86`) are local, independently reviewable commits — no commit
in this phase was squashed or amended. No deployment or push to a remote has been
performed at any point in this phase. No production or development data was deleted;
every destructive-looking operation (destination/package hard delete, image delete) is
reference-counted and refused when anything still depends on the record. Phase 8 has
not been started, per the brief's explicit instruction.

## Phase 8 — Booking inquiry and management system (in progress)

Builds a genuine booking-*inquiry* workflow (never a reservation or payment system — see
`docs/PHASE_8_AUDIT.md`'s "core business definition") on top of Phases 0–7, without
touching the existing public browsing, trip planner, favourites, or admin content
management.

- **Milestone A — Repository audit and booking domain design** (`b239a55`):
  `docs/PHASE_8_AUDIT.md`. Confirms the real `Package` field names/enums (not the
  brief's assumed ones); documents that there is no dedicated package-detail route —
  packages show in a `PackageCard` with a "Price details" side-modal
  (`PackageDetails`), which is where the inquiry form gets added; notes that
  `server/src/services/email/templates.js` already has unused
  `bookingConfirmationEmail()`/`bookingStatusEmail()` scaffolding from Phase 1, with
  wording already close enough to this phase's required tone to wire up directly
  rather than duplicate.
- **Milestone B — `BookingRequest` model and indexes** (`a0ba127`): a self-contained
  `packageSnapshot` subdocument (resolved server-side from the real `Package`
  document, never trusted from the client); `BOOKING_STATUS_TRANSITIONS`, an explicit
  server-side-only transition matrix; `statusHistory` (customer-visible) kept
  structurally separate from `adminNotes` (private) so "never expose admin notes to
  customers" is enforced by simply never selecting that field into a customer-facing
  response; a `confirmation` subdocument set only when an admin explicitly records
  genuine operator confirmation; a partial unique index on `{userId, idempotencyKey}`
  (same pattern as `Trip.sourceLocalId`); `startDate`/`endDate` as plain `'YYYY-MM-DD'`
  strings, matching `Trip`'s existing convention, to avoid timezone-shift bugs. 10 new
  tests.
- **Milestone C — Customer booking-request API** (this entry): `POST
  /booking-requests`, `GET /booking-requests/my`, `GET /booking-requests/:id`, `POST
  /booking-requests/:id/cancel`, every route behind `authenticate` (no guest booking,
  per the brief's explicit scope limit). The request body accepts only a package
  *slug* plus travel/contact details (`.strict()` Zod schema) — `userId`,
  `requestNumber`, `status`, and every package/price/operator field are rejected
  outright if sent, not silently dropped (tested explicitly). The server resolves the
  real `Package` document by slug, refuses an unpublished or `availabilityStatus:
  'unavailable'` package, and builds the snapshot itself; `customerName`/
  `customerEmail` come from the authenticated session, never the request body.
  Idempotency: an `Idempotency-Key` header (validated against a plain
  letters/digits/hyphen/underscore pattern) replays the original request's exact
  response on a repeat instead of creating a second one, scoped per-user via the
  Milestone B partial unique index; a malformed header is rejected before touching the
  database. Every customer-facing query explicitly excludes `adminNotes`
  (`.select('-adminNotes')`), and the one path that can't use `.select()` (the
  freshly-created document) strips it via a shared `toCustomerView()` helper instead of
  trusting every call site to remember. Cross-user isolation follows the exact
  `Trip`/`Favorite` precedent: `GET`/`cancel` on another user's request id returns the
  identical `404` as a nonexistent one, never `403`. Cancellation is only permitted
  from a pre-confirmation status (`CUSTOMER_CANCELLABLE_STATUSES` — deliberately
  excludes `confirmed`, even though the transition matrix technically allows
  `confirmed -> cancelled`, since the brief requires that path to go through an
  authorized *administrative* cancellation workflow instead); an already-terminal
  request returns `409`. Every create/cancel is recorded via the existing
  `recordAuditLog`. 18 new tests. Full regression: 270/270 server tests.
- **Milestone D — Admin booking-request APIs and lifecycle enforcement** (this entry):
  `GET /admin/booking-requests` (search by request number/customer name/customer
  email, filter by status/package slug/date range, sort), `GET
  /admin/booking-requests/:id` (full detail, including `adminNotes` — this is the
  admin-only view, unlike every customer-facing endpoint from Milestone C), `PATCH
  /admin/booking-requests/:id/status`, `POST /admin/booking-requests/:id/notes` — all
  under the same `authenticate`+`authorize('admin')`+CSRF stack as every other
  `/admin/*` route, reusing the exact same controller/route-mounting pattern Phase 7
  established (functions live in `bookingRequest.controller.js`, routed from
  `admin.routes.js`, no duplicate logic). Every status change is checked against
  Milestone B's `BOOKING_STATUS_TRANSITIONS` before being written — an invalid
  transition (e.g. `pending` straight to `confirmed`) is rejected with `409`, and the
  frontend/admin UI is never given a path to assign an arbitrary status. Marking a
  request `confirmed` requires a `confirmation` object (method/reference/confirmedAt/
  explanation) in the same request body — there is no way to reach `confirmed` without
  one, satisfying the brief's requirement that viewing or contacting alone can never
  confirm a request; `recordedByAdminId` is always the acting administrator, from the
  session. Cancelling an already-`confirmed` request additionally requires an explicit
  `operatorCancellationConfirmed: true` acknowledgement in the body — the brief singles
  this transition out as needing "an authorized administrative cancellation workflow",
  not just an ordinary status change, so it's gated beyond the matrix check alone.
  Every status change writes a `statusHistory` entry with a required customer-visible
  `message`; the audit action logged is distinct per outcome
  (`booking.confirm`/`booking.decline`/`booking.admin-cancel`/`booking.status-change`).
  11 new tests. Full regression: 281/281 server tests.
- **Milestone E — Package detail inquiry interface** (this entry): per the Phase 8
  audit's finding that there's no dedicated package-detail route, the inquiry form
  (`BookingInquiryForm`) mounts inside the existing `PackageDetails` side-modal
  (opened from each `PackageCard`'s "Price details" button) rather than replacing any
  of that layout. Shows the package/operator info already there, plus the price
  disclaimer and an explicit "this is a request to review, not an instant reservation"
  statement, before the form fields (dates, traveler count, flexible-dates checkbox,
  preferred contact method, conditionally-required phone, additional requirements).
  Uses the signed-in user's existing name/email (`profile.name`/`profile.email`) for
  display — never collects redundant account credentials. A signed-out visitor sees a
  "Sign in to continue" prompt instead of the form, linking to `/account?next=...`
  (the exact `?next=` redirect `AuthForms` already supported, reused unchanged); the
  `next` value encodes `packages?inquire=<id>`, and `PackageCard` now reads an
  `?inquire=` query param on mount to reopen the same package's modal automatically
  after sign-in — a small, additive change that doesn't touch how any other page using
  `PackageCard` behaves. On success, shows the real `requestNumber` and a link to
  `/account` (where Milestone F adds "My Travel Inquiries"). A fresh idempotency key is
  generated once per form instance (`newIdempotencyKey()`, `useRef`) so a genuine retry
  of the same submission reuses it and safely replays instead of risking a duplicate
  inquiry. New `src/services/api/bookingRequests.js` (createBookingRequest/
  listMyBookingRequests/getMyBookingRequest/cancelMyBookingRequest) — `createBookingRequest`
  is the one call that can't go through the shared JSON `apiFetch` convenience wrapper
  in quite the same way other mutating calls do, since it also needs to conditionally
  attach the `Idempotency-Key` header. 6 new service-layer tests, 3 new frontend
  integration tests (signed-out redirect-to-sign-in, successful submission showing the
  reference, and the conditional-phone validation). Full regression: 281/281 server
  tests, 163/163 frontend tests, production build verified.
- **Milestone F — Customer inquiry management interface** (this entry): a "My travel
  inquiries" panel on `AccountPage` (`MyInquiriesPanel`) listing every inquiry the
  signed-in user submitted — reference, package, dates, traveler count, current status,
  and the latest customer-visible status-history message — with loading/error/empty
  states reusing the existing `EmptyState` component. "View" opens a detail panel
  (`InquiryDetail`, inside the existing `Modal`) showing the full customer-visible
  status history and the indicative price with its disclaimer; `adminNotes` is never
  fetched into this view in the first place (the API never returns it to this
  endpoint). A "Cancel inquiry" action appears only when the request's status is
  still customer-cancellable (mirrors the backend's `CUSTOMER_CANCELLABLE_STATUSES`
  exactly — excludes `confirmed`, with an explicit explanatory message shown instead
  in that case) and goes through the existing `ConfirmDialog` before calling
  `cancelMyBookingRequest`. 2 new frontend integration tests. Full regression:
  281/281 server tests, 165/165 frontend tests, production build verified.
- **Milestone G — Notification model and APIs** (this entry): a generic
  `Notification` model (`userId`, `type`, `title`, `message`, `resourceType`,
  `resourceId`, `readAt`) — booking-specific `type` values today
  (`booking.received`/`under_review`/`operator_contacted`/`awaiting_customer`/
  `confirmed`/`declined`/`cancelled`), but the shape itself assumes nothing about what
  generates a notification. `createNotification()` mirrors `recordAuditLog()`'s
  write-and-move-on philosophy exactly — it catches and logs its own failure rather
  than ever rolling back or failing the real request it's describing. `GET
  /notifications` (filterable to unread-only, returns an `unreadCount` alongside the
  page), `PATCH /notifications/:id/read` (idempotent — re-marking an already-read
  notification doesn't change its `readAt`), `POST /notifications/read-all` — every
  query and mutation scoped to `{userId: req.user._id}`, the same pattern every other
  per-user resource in this codebase already uses, so one user can never read or mark
  read another's notification (returns `404`, not `403`). Wired into
  `bookingRequest.controller.js` at exactly the three points a real notification-worthy
  event happens: `createBookingRequest` (only on the branch that actually creates a new
  document — the idempotent-replay branch returns earlier, so a retried submission
  never double-notifies), `cancelMyBookingRequest`, and the admin
  `updateBookingRequestStatus` (reusing the real, specific customer-visible `message`
  the admin already wrote for the status-history entry, rather than a second generic
  one). 14 new backend tests (10 for the model/API, 2 added assertions in the existing
  booking-request test files confirming notification creation at the create/cancel/
  status-change events). Full regression: 291/291 server tests.
- **Milestone H — Transactional email integration** (this entry): wires up the two
  unused Phase 1 templates the Milestone A audit found —
  `emailService.sendBookingConfirmationEmail`/`sendBookingStatusEmail` — at the same
  three lifecycle points Milestone G's notifications were added, rather than writing
  new templates (their wording already says "This is **not** a confirmed reservation"
  and reports status changes accurately). A `safeSendEmail()` wrapper mirrors
  `recordAuditLog`/`createNotification`'s write-and-move-on philosophy exactly — brief
  §17 is explicit that an email-provider failure must never roll back or fail a
  request that already saved successfully, a stricter rule than the plain unguarded
  `await emailService.send...()` Phase 5's auth flows use, applied deliberately only
  here per that explicit instruction. Reuses the existing mock/Resend provider
  selection (`getEmailProvider()`) unchanged — nothing here claims a real send occurred
  when the mock provider is active, since the controller never inspects or surfaces
  the provider's return value to the client at all. 4 new tests, including one that
  forces the provider to reject and confirms the booking request/status-change is
  still saved successfully regardless. Full regression: 295/295 server tests.
- **Milestone I — Admin dashboard and booking-management interface** (this entry):
  `GET /admin/dashboard` now returns a real `bookingRequests` block (per-status counts
  via a single `$group` aggregation, a `total`, and the 5 most recent inquiries) —
  every existing key (`users`/`destinations`/`packages`/`stories`/`recentActivity`) is
  unchanged. These are genuine counts from the real `BookingRequest` collection, not
  the kind of fabricated booking statistic Phase 7 was explicitly told never to add —
  the distinction the brief draws is between "invent numbers ahead of a real
  collection" (still forbidden) and "report real numbers from a collection that now
  exists" (this). Frontend: `BookingRequestsPage.jsx` (search by reference/customer
  name/email, status filter, pagination) and `BookingRequestDetailPage.jsx` (full
  detail — customer info, the package snapshot with its "stays fixed even if the live
  package changes" note, operator confirmation record when present, the complete
  customer-visible status history, and the internal-notes panel, clearly labeled
  "never shown to the customer") reuse every admin primitive Phase 7 built
  (`DataTable`, `Pagination`, `AdminState`, `Field`/`SelectInput`/`CheckboxInput`) —
  no new table/form/pagination component was invented. The status-change form only
  ever offers the statuses the request's current status can actually move to (a
  frontend copy of the transition matrix, UX only — the server re-validates every
  transition independently regardless of what this form offered); choosing `confirmed`
  reveals the required confirmation fields, and cancelling an already-`confirmed`
  request reveals the required acknowledgement checkbox — both exactly mirroring the
  server-side requirements from Milestone D, so a form submission that would be
  rejected server-side is already disabled or incomplete client-side. Added to
  `AdminLayout`'s sidebar nav and the dashboard, which also gained a "Recent booking
  inquiries" panel alongside the existing "Recent administrative activity" one. 1 new
  backend test (dashboard booking-request stats). Full regression: 296/296 server
  tests, 165/165 frontend tests, production build verified.
- **Milestone J — Audit logging, security and data-reference protection** (this
  entry): audit logging and the security test checklist (brief §21) were already
  fully satisfied by milestones C/D/H's own work — cross-checked explicitly against
  the brief's list (anonymous/cross-user rejection, `.strict()`-schema rejection of
  package/price/operator/status/confirmation injection, admin-only booking endpoints,
  mandatory operator confirmation, admin-notes isolation, email-failure resilience)
  and found no gap requiring new code. The one genuinely new piece: `deletePackage`
  now also checks `BookingRequest.countDocuments({packageId: pkg._id})` alongside the
  existing trip-reference check, and refuses the hard delete (409) if any booking
  request references the package — brief §19's explicit requirement that a
  booking-reference must not be broken by deletion, distinct from (and in addition to)
  the package snapshot already being self-contained. 1 new test.
  - **Real-database verification** (brief §22), run against the actual Docker-backed
    dev MongoDB (`explore-pakistan-mongo-dev`) via a real, independently-started
    Express process (not Supertest/mongodb-memory-server) and `curl` acting as the
    client: registered and verified a real traveler account; logged in; submitted a
    real inquiry against a real seeded package (`tt-murree`), with an
    `Idempotency-Key` header; retrieved it through `GET /booking-requests/my` and
    `GET /booking-requests/:id`; **killed and restarted the Express process
    independently** and confirmed the inquiry was still there, unchanged — real
    persistence, not an in-memory artifact; registered a second real user and
    confirmed they got an identical `404` reading the first user's request and an
    empty list of their own; created a real administrator account directly in the
    database (the only way one can be created, per Phase 5); as that admin, moved the
    request `pending → under_review → operator_contacted`, added an internal note
    explicitly labeled `TEST DATA ONLY`, then recorded a confirmation explicitly
    labeled `SIMULATED TEST DATA ONLY: this is a Phase 8 verification run, not a real
    operator reply` — never represented as a genuine reservation; verified the full
    4-entry customer-visible status history; verified all 4 real `Notification`
    documents persisted with the correct type/message, and that `adminNotes` was
    absent from every customer-facing response throughout; verified 5 real `AuditLog`
    entries with correct actor attribution and no sensitive fields; verified the
    dashboard's `bookingRequests` stats matched the real data (`total: 1,
    confirmed: 1`). **Every test-created record (3 users, 1 booking request, 4
    notifications, 5 audit-log entries) was then deleted** via a cleanup script
    scoped by exact email/id match, verified afterward to leave zero matching
    records; no existing seeded or real data was touched, and the Docker volume was
    never altered or removed.
  - Full regression (after the schema change, before the live verification):
    297/297 server tests, 165/165 frontend tests, production build verified.
- **Milestone K — Full testing, real-database verification and documentation** (this
  entry): the real-database verification was carried out as part of milestone J above
  (folded in since it logically verified that milestone's data-reference change
  against real data too) — see that entry for the full account. This entry is the
  final documentation and regression pass.
  - **New**: `docs/BOOKING_REQUESTS.md` (full lifecycle, the transition matrix, the
    package-snapshot and idempotency mechanics, the customer/admin visibility split,
    notification/email integration, the package-deletion guard, and a pointer to
    every relevant test file) and `docs/NOTIFICATIONS.md` (model, creation pattern,
    API, testing, known limitations).
  - **Updated**: `docs/DATABASE_SCHEMA.md` (`bookingrequests` and `notifications`
    collections), `docs/API_DOCUMENTATION.md` (`/booking-requests`, `/notifications`,
    and the four new `/admin/booking-requests*` rows), `docs/SECURITY.md` (a full
    "Booking inquiries and notifications" section cross-referencing every server-side
    check from milestones C/D/H/J), `docs/ADMIN_DASHBOARD.md` (the booking-inquiry
    management area and the dashboard's real per-status counts). `docs/DEPLOYMENT.md`
    needed no change — Phase 8 introduces no new environment variables, reusing the
    existing email-provider configuration unchanged.
  - **Final regression**: 297/297 server tests, 165/165 frontend tests, production
    build (`npx vite build`) succeeds — re-run clean after every documentation change
    in this entry, not assumed from an earlier run.

### Phase 8 completion summary

All ten Phase 8 commits (`b239a55` milestone A through `e364bc8` milestone J, plus
this entry's documentation-only commit for milestone K) are local, independently
reviewable commits — no commit in this phase was squashed or amended. No deployment or
push to a remote has been performed at any point in this phase. No production or
development data was deleted — the one real-database verification run in milestone J
created only test-prefixed records (`phase8-verify-*` emails, a clearly-labeled
`TEST DATA ONLY`/`SIMULATED TEST DATA ONLY` internal note and confirmation reference)
and removed every one of them afterward, verified clean. No real payment processing,
fake instant booking, or fake supplier reservation was implemented anywhere in this
phase — `bookingMode` stays permanently `'inquiry-only'`, and a request only reaches
`confirmed` when an administrator explicitly records genuine operator confirmation
details. Phase 9 has not been started, per the brief's explicit instruction.

## Phase 9 — Destination reviews (9A–9I)

A customer rating/review system for destinations — submission, moderation, public
display, dashboard statistics, and moderation-outcome notifications — delivered as
nine milestones, each independently committed except 9A (an audit document only) and
9I (this entry, documentation plus one navigation fix). See `docs/REVIEWS.md` for the
full, consolidated technical reference; this entry is the phase-by-phase history.

- **9A — Repository audit** (`docs/PHASE_9_AUDIT.md`, intentionally uncommitted and
  untracked throughout 9A–9I per the brief's explicit instruction): confirmed, by
  exhaustive search, that zero review/rating/comment/community functionality existed
  anywhere in the codebase; proposed the destination-only (never package/story) scope,
  no "verified visit" badge (a confirmed booking is never proof of travel), dynamic
  aggregate computation (no denormalized counter), and reuse of every existing
  admin/audit/notification primitive that the following milestones then followed.
  No source, config, dependency, or database change — only this one file was written,
  and it was never staged or committed in any later milestone.
- **9B — Review model and destination deletion protection** (`d194ed0`): the `Review`
  model (`userId`, `destinationId` — no denormalized `destinationSlug`, since a
  destination's `slug` is admin-editable — `rating`, `title`, `body`, `status`,
  `moderation`), its three real indexes (the unique `{userId, destinationId}` duplicate
  guard verified against an actual initialized database index, not assumed from the
  schema declaration), and `deleteDestination` extended to also refuse (409) a
  destination referenced by a review, alongside the existing trip/favourite checks.
  19 new model tests, 3 new destination-deletion tests. Full regression: 319/319
  server tests (via `--maxWorkers=1`, documenting the same intermittent fork-worker
  flake seen in earlier phases).
- **9C — Customer review APIs** (`bec1a80`): `GET /reviews/destination/:slug` (public,
  paginated, sortable, with a real dynamic average/count/distribution — `null`/zero
  when empty, never fabricated), `POST /reviews`, `GET /reviews/my`, `PATCH`/
  `DELETE /reviews/:id` (owner-scoped, identical 404 for missing/foreign-owned).
  Deliberately no `isOwner` field on public items and no optional-auth refactor
  — documented, not silently assumed — since the catalogue's small size makes a
  later `GET /reviews/my` page-walk on the frontend both correct and cheap. Rate
  limiting (5/account/hour, 20/IP/hour) proven in isolation. 52 new tests. Full
  regression: 371/371 server tests (`--pool=threads --no-file-parallelism`, the stable
  command used from this milestone forward).
- **9D — Admin moderation APIs** (`de5fca8`): `GET /admin/reviews` (status/
  destinationSlug filters, default `pending`), `GET /admin/reviews/:id`,
  `PATCH /admin/reviews/:id/status` (publish/reject, mandatory validated reason,
  server-resolved moderator identity/timestamp, explicit transition matrix, `409` for
  an invalid transition or a repeat of the current status), `DELETE /admin/reviews/:id`
  (permanent). Every successful action audit-logged (`review.publish`/`review.reject`/
  `review.delete`); no audit entry for any failed/unauthorized/invalid attempt. 60 new
  tests. Full regression: 431/431 server tests.
- **9E — Customer review frontend** (`417c0f5`): the destination-page review section
  (rating summary with an accessible, text-based distribution; published review cards;
  sort; load-more pagination), an accessible keyboard star-rating input, the
  submission/edit form (shared), sign-in redirect reusing the existing `?next=`
  mechanism, and the Account page's "My Reviews" panel — all added to `src/main.jsx`
  following this project's existing single-file convention. No backend change was
  needed. 24 new frontend tests. Full regression: 189/189 frontend tests; production
  build verified. Browser visual verification was not performed — no interactive
  browser tool was available in that session, stated plainly rather than claimed.
- **9F — Admin moderation frontend** (`6a8919a`): `ReviewsPage`/`ReviewDetailPage`
  (`/admin/reviews[/:id]`), reusing the existing `DataTable`/`Pagination`/`AdminState`/
  `ConfirmDialog` exactly as the booking-inquiry admin pages already do; a new
  "Reviews" nav entry. Documented and worked around a real backend-contract finding
  (not a backend change): `PATCH .../status`'s response is `review.toObject()`, a
  different shape than the list/detail view, so the frontend re-fetches the detail
  view after every successful mutation instead of trusting that response body. 32 new
  tests. Full regression: 221/221 frontend tests; production build verified. Browser
  verification again not performed/available.
- **9G — Admin dashboard review statistics** (`6f6a1ed`): one additive
  `reviews: {total, pending, published, rejected}` block on `GET /admin/dashboard`
  (one `$group` aggregation over `Review`, alongside the existing booking-request
  aggregation — not four separate queries), a new "Reviews" stat card, and the
  smallest compatible frontend change needed to make its pending-filtered link work:
  `ReviewsPage` previously ignored the URL entirely and now reads an initial
  `?status=`. 16 new backend tests, 9 new frontend tests. Full regression: 440/440
  server tests, 230/230 frontend tests (`--pool=threads --no-file-parallelism`,
  noting the default parallel pool's transient timing flakiness under machine load,
  not a regression); production build verified.
- **9H — Moderation outcome notifications** (`c3ab918`): `review.published`/
  `review.rejected` added to the existing `Notification` model's type enum (no new
  model/collection); `createNotification()` called from
  `updateReviewModerationStatus` after the status change and audit entry are already
  committed, with the recipient always `review.userId` and the destination name
  resolved server-side — reusing the existing fail-safe service unchanged, proven by
  a test that mocks `Notification.create` to reject and confirms the moderation
  response, review status, and audit entry are all unaffected. On the frontend: no
  notification UI had existed anywhere before this milestone (the Phase 8 API had
  never been consumed), so a new adapter and a new "Notifications" panel on the
  Account page were added — the smallest coherent integration, not a new
  notification system. 13 new backend tests, 17 new frontend tests. Full regression:
  453/453 server tests, 242/242 frontend tests; production build verified. No review
  email was added; Phase 8's booking email behavior was left untouched.
- **9I — Final audit, end-to-end verification, and documentation** (this entry):
  - **Source audit**: re-inspected the complete review-related backend and frontend
    surface against the 9A–9H briefs. One genuine defect found and fixed: the
    Phase 9H notification's "View in My Reviews" control was a bare
    `<a href="#my-reviews">`, which only ever worked because the Notifications panel
    happens to render exclusively on the Account page itself — it was not a real
    `/account#my-reviews` navigation as the 9I brief's mandatory acceptance scenario
    requires, and would not have worked from anywhere else. Fixed by changing it to a
    React Router `<Link to="/account#my-reviews">` and adding a small
    `useLocation().hash`-driven scroll-to-anchor effect on `AccountPage` (since a
    router `Link` navigation, unlike a bare anchor click, does not trigger the
    browser's native scroll-to-anchor behavior). 1 new test added
    (`src/notifications.test.jsx`) asserting the real resulting pathname and hash
    after a click; the existing href-assertion test was updated to expect
    `/account#my-reviews` instead of the old bare `#my-reviews`. No other defect was
    found in the backend or frontend review/notification/dashboard code across this
    audit — every other invariant the brief asked to re-verify (ownership, CSRF,
    cross-user isolation, moderation transitions, aggregation correctness, privacy of
    the rejection reason, fail-safe notification behavior, destination-deletion
    protection) was already covered by the existing automated suites from 9B–9H and
    re-confirmed passing, and separately re-confirmed live against real MongoDB below.
  - **Real-database end-to-end verification**, run against the actual Docker-backed
    dev MongoDB (`explore-pakistan-mongo-dev`, database `explore_pakistan_dev`,
    positively confirmed as the configured target before connecting) via a real,
    independently-started Express process on an alternate port and `curl` as the
    client — not Supertest/mongodb-memory-server: registered and verified two real
    traveler accounts and one real administrator account (promoted via the same
    direct-database bootstrap `createAdmin.js`-equivalent step used in every earlier
    phase's live verification, never by fabricating a session); used one of the 16
    pre-existing published destinations (`deosai`), never creating or modifying a
    destination record. Verified the complete lifecycle end to end: Customer A
    submitted a review (confirmed `pending` in MongoDB directly, visible only via
    their own `/reviews/my`, invisible to Customer B and to the public API, excluded
    from the aggregate); Customer B's attempts to edit/delete it and to call any
    `/admin/reviews` route were rejected (`404`/`403`); an attempt to hard-delete the
    referenced destination was refused (`409`, `reviewRefCount: 1`); the administrator
    published it (audit entry recorded with the correct actor, exactly one
    `review.published` notification created for Customer A only — zero for the admin
    or Customer B — public API and dashboard stats updated correctly); Customer A
    edited it (status real-returned to `pending`, moderation cleared, vanished from
    the public list and aggregate again, no edit notification created); the
    administrator rejected it with a real reason (reason visible only via Customer
    A's own `/reviews/my`, confirmed absent from the public API response text, a
    `review.rejected` notification created whose message was confirmed not to contain
    the reason text); the administrator republished it (reason cleared, a fresh
    `review.published` notification created — 3 notifications total by this point,
    confirming reversals are new events, not reused ones); Customer A deleted it
    (public list/aggregate returned to empty/zero; the 3 notifications and 3 audit log
    entries from this run were confirmed still present, i.e. deletion never retroactively
    erases history); dashboard `reviews` stats were checked at every status
    transition and matched exactly (`1/1/0/0` → `1/0/1/0` → `0/0/0/0` after deletion).
    A live (non-mocked) notification-outage simulation was deliberately not attempted
    against the shared running process, to avoid any risk to it; the existing mocked
    automated test (9H, re-confirmed passing in this milestone's regression) is the
    evidence for that specific requirement. **Cleanup**: all 3 test user accounts and
    their 3 notification/3 audit-log records were removed via a script scoped by
    exact email match; the database was re-queried afterward and found to exactly
    match its pre-verification baseline (`users: 0, reviews: 0, notifications: 0,
    auditlogs: 0, destinations: 16` — unchanged) — no pre-existing data was touched,
    no collection was dropped or reset.
  - **Browser visual verification**: not performed. No Playwright/Cypress/other
    browser-automation framework exists in this repository, and no interactive
    browser tool was available in this session, consistent with every prior Phase 9
    frontend milestone (9E, 9F, 9H). This limitation is stated here plainly rather
    than substituted with unit-test results presented as visual confirmation.
  - **Final regression**, re-run after the navigation fix above: 453/453 server tests
    (`npx vitest run --pool=threads --no-file-parallelism`, server/), 243/243 frontend
    tests (same command, root), production build (`npx vite build`) succeeds with no
    new warnings.
  - **New documentation**: `docs/REVIEWS.md` (the canonical, consolidated reference —
    overview, scope, lifecycle, schema, indexes, every customer/admin endpoint with
    real request/response examples, auth/CSRF/validation/rate-limiting, privacy and
    moderation rules, aggregation, pagination, frontend/admin integration, dashboard
    statistics, notification types/delivery/read-unread/fail-safe behavior, testing
    strategy, known limitations, and explicitly deferred features).
  - **Updated documentation**: `docs/DATABASE_SCHEMA.md` (`reviews` collection, the
    extended `notifications` type enum, a destination-deletion-guard note),
    `docs/API_DOCUMENTATION.md` (`/reviews` and `/admin/reviews*` endpoint tables, the
    dashboard's `reviews` block, the extended notification-type note),
    `docs/SECURITY.md` (a full "Destination reviews and moderation" section plus a new
    "Known limitations" entry on the lack of a site-wide notification entry point),
    `docs/ADMIN_DASHBOARD.md` (the review-moderation area, the dashboard's review
    stat card), `docs/NOTIFICATIONS.md` (the two new types, recipient/content/
    fail-safe behavior, the Account-page panel, the `/account#my-reviews`
    navigation, and two new "Known limitations" entries). `docs/PHASE_9_AUDIT.md` was
    read but never modified.

### Phase 9 completion summary

All eight review-feature commits (`d194ed0` 9B through `c3ab918` 9H) plus this entry's
one navigation-fix-and-documentation commit are local, independently reviewable
commits — none squashed or amended. No deployment or push to a remote has been
performed at any point in this phase. The one real-database verification run (9I)
created only clearly-scoped test accounts and records, all removed afterward and
confirmed clean against the pre-verification baseline; no pre-existing destination,
user, or other application data was modified or deleted. No package review, story
comment, helpful vote, review report, verified-visit badge, review email, AI/LLM
feature, denormalized rating counter, or second notification system was implemented
anywhere in this phase. All Phase 8 booking-inquiry behavior (lifecycle, transition
matrix, snapshot, idempotency, notifications, email) remains intact and unmodified —
confirmed by its own test suites passing unchanged in every full regression run
throughout Phase 9. Browser visual verification was not performed in any Phase 9
milestone, stated honestly rather than claimed; every other acceptance criterion in
the 9I brief was verified either by the automated suites, by the real-MongoDB
end-to-end run, or both.
