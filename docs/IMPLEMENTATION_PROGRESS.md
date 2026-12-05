# Implementation Progress

## Phase 0 — Repository inspection and baseline ✅ complete
- Full feature/route/data inventory written to `docs/PROJECT_AUDIT.md`.
- Git initialized; working tree committed as baseline (`4f2455e`).
- Baseline build recorded: clean, 652 KB JS / 321 KB CSS (182 KB / 49 KB gzip).

## Phase 1 — Modular frontend prep + Express foundation 🔶 in progress

**Frontend:**
- ✅ Vitest + Testing Library installed, `npm test` wired up.
- ✅ `src/data/taxonomy.js` extracted from `main.jsx` (REGIONS, CATEGORIES, SEASONS,
  BUDGETS, STYLES, COMPANIONS, DIFFICULTIES, DURATIONS, CITIES) — 16 characterization
  tests, build verified byte-identical bundle behavior.
- ✅ `src/utils/format.js` extracted (formatPkr, formatDate, cx, uid, toNumber, labelOf,
  regionName, formatCoords, durationLabel) — 18 characterization tests.
- ⏳ Remaining extraction (not yet done): `DESTINATIONS`, `TOUR_PACKAGES`,
  `MEMBERSHIP_PLANS`, `STORIES`, `QUIZ_QUESTIONS`, `FAQ_ITEMS`, `CURATED_ROUTES` data;
  then the pure domain functions (`filterDestinations`, `rankDestinations`,
  `calculateBudget`, `memberPrice`, `buildItinerary`, `generateConciergeResponse`, etc.);
  then component/page extraction into `src/components/`, `src/pages/`, `src/hooks/`,
  `src/context/`. Each step follows the same pattern: extract → import → build → test → commit.
- ⚠️ **Security finding**: `npm audit` flags `react-router-dom` (currently v6.28) for
  known CVEs including an open-redirect bypass and a ReDoS in route matching, fixed only
  in v7.x — a breaking major upgrade. Not applied yet; needs a deliberate, tested upgrade
  pass across all 20 routes before the brief's Phase 11 security hardening, or sooner if
  you'd rather do it now. Flagging per the "never silently ignore" rule (brief §4.11).

**Backend:**
- ✅ `server/` scaffold created: Express app with Helmet, CORS allowlist (env-driven),
  JSON body limit, rate limiting, request-id correlation, centralized error handler,
  consistent `{success, message, data|errors}` response envelope.
- ✅ `GET /api/v1/health/live` and `GET /api/v1/health/ready` implemented and verified
  by both Supertest (3 passing tests) and a real `curl` against the running process.
  `/ready` correctly returns 503 when no `MONGODB_URI` is configured — confirmed this is
  the current state (no Atlas connection string provided yet).
- ⏳ No Mongoose models, no data routes, no auth yet — blocked on the decisions below.

## Blocked — needs your input before Phase 2 can start

1. **MongoDB**: Atlas connection string, or would you rather run MongoDB locally for
   development? (Local is free and fine for now; Atlas is needed for the real deployed
   backend eventually either way.)
2. **Backend hosting**: brief assumes Render — confirm, or name another Node host.
3. **Transactional email provider** (for verification/reset emails, Phase 5/9): no
   provider chosen yet (e.g. Resend, SendGrid, Postmark — Resend has the simplest free tier).
4. **Cloudinary**: only needed for *new* administrator-uploaded images later (Phase 16).
   Existing 38 MB of destination photos stay local per the brief — can defer this entirely
   until the admin dashboard phase.
5. **react-router-dom v6→v7 upgrade**: do it now (safer long-term, some route-behavior
   re-verification needed) or defer to Phase 11 as originally planned?

Nothing else is blocking — Phase 1's remaining frontend modularization work can continue
immediately regardless of the above.
