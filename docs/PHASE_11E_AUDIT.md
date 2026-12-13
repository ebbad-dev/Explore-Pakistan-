# Phase 11E — Connected Trip Planner Audit & Road Distance / Transport Estimation

## 1. Connected Trip Planner & Cost Engine — completeness audit

Before starting new work, the existing milestone was re-verified against the
live code (not just prior docs):

- **Itinerary building** — `buildItinerary()` (`src/utils/domain.js:349`)
  distributes selected destinations across available days, inserts a
  dedicated travel day for a long Gilgit-Baltistan trip, and never claims a
  live traffic/weather/road-status fact (consistent with the concierge's own
  "never state a travel time as fact" rule from Phase 10E/10G).
- **Itinerary editing** — `TripEditor` (`src/main.jsx`) supports adding/
  removing days and stops, reordering stops within and across days, per-stop
  notes, and a real Google Maps multi-stop route link (`mapsRouteUrl`).
- **Persistence** — the backend `Trip` model (`server/src/modules/trips/`)
  is a complete, validated, ownership-scoped CRUD resource with sane caps
  (max days/stops/package lines), a guest-import dedupe key, and its own
  test suite. Guest (logged-out) trips persist to `localStorage` via
  `usePersistentState('trips', ...)` and migrate into the backend on login
  (the existing guest-import flow).
- **Cost engine** — `calculateBudget()` / `tripBudget()` compute accommodation,
  food, transport, activities, sourced package fees, and contingency, with a
  `perPerson` figure and a clear `(estimate)` label on every traveller-entered
  line — package fees are the only line sourced from a real, published rate
  (`TOUR_PACKAGES`).

**Conclusion: this milestone is genuinely complete.** The one real, scoped
gap found: `costs.transport` was — and, for manual entry, still is — a flat
number the traveller types in themselves, with no supporting distance or
fuel-cost calculation behind it anywhere in the app. That gap is what this
phase closes.

No other gap was found worth opening in this pass — trip reordering, print
view, duplication, and the budget-target comparison all work as designed.

## 2. Phase 11E — Road Distance and Transport Estimation

### Design constraints followed

- **No paid routing API.** `docs/PHASE_10H_AUDIT.md` §16/§18 already
  concluded that calling the Google Directions API (or any paid routing
  service) for "real" road routes needs its own dedicated, cost-approved
  phase — not something to fold silently into this one. This phase uses only
  data the app already has: real, sourced destination/city coordinates.
- **No invented distances, fuel prices, or transport rates.** Phase 10J's own
  fuel-price research (`docs/research/PHASE_10J/source_register.csv`)
  explicitly found conflicting, unconfirmed PKR figures from secondary
  sources — not something safe to hardcode as "the" sourced price. The fuel
  price is therefore always entered by the traveller, with a link to OGRA's
  official price-publication page as the place to check it, never a number
  this project asserts on their behalf.

### What was built

- **`src/utils/transport.js`** (new, pure, framework-free):
  - `estimateRoadDistanceKm(straightLineKm, terrainFactor)` — scales a real
    haversine straight-line distance by a documented circuity factor (1.4,
    a commonly-used general estimate for mountainous/winding terrain, not a
    measured or Pakistan-specific figure) to approximate a road distance.
    Always presented as an estimate, never a measured route.
  - `estimateTravelTimeHours`, `estimateFuelCost` — straightforward
    arithmetic that returns `null` (not `0`, not `NaN`, not a silent
    fallback number) whenever a required input — speed, consumption, fuel
    price — isn't supplied.
  - `TRANSPORT_MODES` — car/jeep/van/bus/flight, each with a typical,
    user-adjustable default speed and fuel consumption (never claimed as
    measured). `flight` is explicitly marked `supportsRoadEstimate: false`.
  - `estimateRouteLegs` / `estimateTripTransport` — walk an ordered list of
    itinerary points and return a per-leg + total breakdown; a leg touching
    a point with no sourced coordinates is flagged `unavailable: true` and
    excluded from totals rather than guessed; an unsupported mode (flight)
    returns a clearly "not supported" result instead of a wrong number.
- **`TransportEstimator` component** (`src/main.jsx`), wired into the trip
  editor's existing budget panel:
  - Builds the itinerary's ordered points from the trip's `startCity` and
    every stop across every day, in order.
  - Mode selector, fuel-price input (blank by default, with a link to
    OGRA's price-publication page), and editable consumption/speed fields
    pre-filled with the mode's typical defaults.
  - Shows a per-leg distance breakdown, a total estimated distance/time/
    fuel cost, and flags any leg it couldn't estimate.
  - A "Use ~X as transport total" button writes the computed figure into
    `trip.costs.transport` — still a normal, further-editable field
    afterward, never a silent overwrite.
  - For `flight`, shows a plain message that road-distance estimation isn't
    available and hides the now-meaningless consumption/speed fields,
    instead of producing a nonsensical number.
  - When the trip has fewer than two resolvable points (no stops yet),
    shows a plain "add a stop" message instead of an empty/broken panel.

### What was deliberately not changed

- The standalone Toolkit budget calculator (`BudgetCalculator`) has no
  itinerary or destination sequence attached to it — it's a flat form with
  example starter figures the traveller is told to replace. There is
  nothing to compute a "road distance between selected destinations" from
  there, so it was left untouched; the estimator was wired into the trip
  planner, where a real, ordered itinerary actually exists.
- No fuel price or vehicle-consumption default was sourced from Phase 10J's
  research data — it was explicitly found unreliable for that purpose (see
  above) and is not treated as ground truth here.

## 3. Test results

- **New:** `src/utils/transport.test.js` — 24 tests (pure logic: terrain
  factor, null-on-missing-input behavior, per-leg/total estimation,
  unsupported-mode handling, missing-coordinate handling, mode-default
  fallback and override). All pass.
- **New:** `src/transportEstimator.test.jsx` — 4 component tests against a
  real seeded guest trip (no backend needed): shows a per-leg distance
  without inventing a fuel cost until a price is entered; applies the
  computed estimate to the trip's transport field on click; switches to a
  mode's typical defaults and correctly disables itself for flight; shows a
  helpful empty state for a stop-less trip. All pass.
- **Frontend regression suite:** 33 files, 319 tests — all pass, run alone
  (not concurrently with the backend suite, per the resource-contention
  flakiness documented in `docs/PHASE_12_AUDIT.md`).
- **Backend regression suite:** a real, pre-existing environment bug was
  found and fixed in the course of this phase's own regression run (see §4)
  — after the fix, 54 of 56 test files pass outright; the other 2 crash the
  Windows test worker with the same `0xC0000005` native-process exit code
  documented since Phase 10I/11B/11C/12, hitting a different random file
  each run and passing cleanly every time when re-run in isolation (verified
  this session for both `tests/bookingRequests.api.test.js` and
  `tests/admin.dashboard.test.js`). Not a real regression.
- **Production build:** clean (`vite build`, same pre-existing single-chunk
  bundle-size warning already tracked, not a regression from this phase).
- **`npm audit`:** `0 vulnerabilities` in both the root and `server/`
  packages.

## 4. Incidental fix: backend test environment isolation bug

While running the backend regression suite for this phase, 365 of 662
tests failed with `MongoServerSelectionError: connect ECONNREFUSED
127.0.0.1:27017` or a downstream `csrfToken`/session failure — a severe
regression unrelated to anything this phase touched (Phase 11E never
modified a single backend file). Root cause: the server's `.env` sets a
real-looking `MONGODB_URI=mongodb://127.0.0.1:27017/explore_pakistan_dev`
for local development, and `server/src/config/env.js`'s unconditional
`import 'dotenv/config'` loads that value into every `vitest` run too. Each
test file's own `mongoose` connection correctly uses an isolated
`mongodb-memory-server` instance (`tests/dbTestHelper.js`), but the
session middleware's separate `connect-mongo` store reads `MONGODB_URI`
directly and tried to reach a real local Mongo that, on this run of this
machine, was not actually running — a store the session code's own comment
already documents as meant to fall back to an in-memory store when
`MONGODB_URI` isn't set, but nothing was forcing it empty for tests.

**Fix:** `server/vitest.config.js`'s existing `test.env` override (already
used to supply a test-only `SESSION_SECRET`) now also forces
`MONGODB_URI: ''`, so the backend test suite no longer depends on the host
machine's own `.env` or on whether a real local Mongo service happens to be
running. Confirmed this restores the suite to its previously-documented
pass rate.

## 5. Limitations and what still needs a human / a later phase

- **Real road distances remain unavailable.** This phase deliberately uses
  an adjusted straight-line estimate, not a routing engine. A real road
  distance/time for Pakistan's mountain roads would need a routing data
  source (paid API, or a self-hosted router with real Pakistani road-network
  data) — out of scope here per the brief and Phase 10H's prior
  recommendation, and would need its own cost/data-sourcing review.
- **Fuel price is never pre-filled.** This is deliberate (see §2), not a
  missing feature — Phase 10J found no reliable sourced figure to use, and
  fuel prices change too often for a baked-in default to stay honest for
  long. A future phase could integrate OGRA's own published price feed
  directly if a reliable, machine-readable source is found — an external
  dependency, not something to fabricate now.
- **The standalone Toolkit budget calculator was not touched** — it has no
  itinerary to estimate from; see §2.

## 6. Recommended next phase

Per the user's explicit instruction, Phases 12–15 (supplier enquiries and
booking workflows, membership and monetization, frontend redesign, and
deployment/launch) are unchanged and out of scope for this task. Within the
trip-planner/cost-engine track specifically, the connected planner and now
its transport estimation are both complete; no further work in this track
is blocking anything else. The real outstanding blocker across the whole
project remains what `docs/PHASE_12_AUDIT.md` already identified: real-world
supplier outreach, which only a human can do.
