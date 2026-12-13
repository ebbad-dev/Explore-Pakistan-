# Phase 11D — Marketplace Supply & Readiness

> **Numbering reconciliation (done in Phase 12):** this document was originally written
> and committed (`02f6db1`) as "Phase 12." That numbering didn't match the project's
> actual roadmap, where Phase 12 is "Supplier Enquiries & Booking Workflows" — see
> `docs/PHASE_12_AUDIT.md`. This work is really the fourth milestone in the Phase 11
> supplier/marketplace-foundation series (after 11A–11C's data model, admin workflow and
> E2E coverage, and before 11E's trip-planner transport estimation), so this file has
> been renamed from `PHASE_12_AUDIT.md` to `PHASE_11D_AUDIT.md` and every in-body
> "Phase 12" reference below should be read as "Phase 11D." No code changed as part of
> this rename — it is a documentation-only correction.

## Audit: what existed before this phase

- **Supplier/evidence data model and admin workflow** (Phases 11A–11C): fully built —
  `Supplier`/`SourceEvidence` models, independent verification-status fields (identity,
  government registration, licence, partnership, moderation, publication eligibility),
  the `isPublished` publication safeguard (schema-enforced: only settable once
  `moderationState === 'approved'`), an internal admin UI for listing/creating/editing/
  evidence-attaching suppliers, and a real browser-based E2E suite covering the whole
  workflow against an isolated database.
- **Research data** (`docs/research/PHASE_10J/*.csv`): 11 supplier *leads*, plus small
  accommodation-rate, restaurant-menu, tour-quotation and destination-coverage samples.
  Every one of these files is explicitly annotated "research lead only — do not publish
  as a verified/partner supplier" and none has ever been seeded into the database — the
  live `Supplier` collection is, correctly, still empty in every environment.
- **The one real gap found**: there was no public, customer-facing read path for
  suppliers at all. The model's own comment said so explicitly ("this project's
  marketplace has no public supplier endpoint yet at all"), and Phase 11B's admin
  routes were deliberately scoped to stay internal. A fully-built verification pipeline
  with nothing at the end of it is not yet a marketplace.

## What this phase completed

1. **Public supplier read API** (`GET /api/v1/suppliers`, `GET /api/v1/suppliers/:id`,
   `server/src/modules/suppliers/supplier.routes.js`) — unauthenticated, returns only
   `isPublished: true` records, through a dedicated `toPublicSupplier` projection that
   strips `internalNotes`, raw `evidenceRefs`/licence-identifier `evidenceRef`s,
   `moderationState` and `publicationEligibility`, and filters social profiles down to
   ones an admin has actually opened and confirmed (`independentlyVerified: true`).
   Honest status fields (identity/government-registration/licence/partnership) **are**
   shown — hiding them would defeat the purpose of having verified them. A draft id and
   a nonexistent id both 404 identically, so existence of unpublished records is never
   leaked. 11 new backend tests (`server/tests/suppliers.public.test.js`).
2. **Public `/partners` page** (`src/main.jsx`'s new `PartnersPage`/`PartnerCard`,
   `src/services/api/suppliers.js`) — search, business-type filter, load-more
   pagination, and an explicit per-card disclaimer that a listing is not a current-price
   or availability guarantee. 4 new frontend component tests
   (`src/partnersPage.test.jsx`) plus a real end-to-end test
   (`e2e/admin/partners.spec.js`) that creates a supplier through the real admin UI,
   confirms it is invisible on `/partners` while a draft, then approves and publishes it
   through the real UI and confirms it appears there with its honest default statuses.
3. **Fixed now-stale test assumptions**: the Phase 11C E2E suite's "there is no public
   API endpoint exposing suppliers at all" test and its "a published supplier still
   never appears on any public endpoint" test both asserted the pre-Phase-12 absence of
   this endpoint; both were rewritten to assert the new, correct behaviour (safe
   projection, 401 on the admin API without a session) instead of deleting the coverage.
4. Updated the now-inaccurate comment in `admin.routes.js` that claimed no public
   endpoint existed.

## Explicit non-work: what was deliberately NOT done, and why

- **No supplier records were created, imported, or seeded.** The research CSVs remain
  leads only. Turning any of the 11 leads into a real `Supplier` document requires a
  human to actually contact the business, confirm details, and decide whether to record
  it — not something achievable from inside this codebase. **This is the actual
  blocker on real listings existing at all** — the pipeline end-to-end now works, but it
  has nothing flowing through it yet.
- **No supplier/package/destination cross-linking** (e.g. "verified operators in Hunza"
  on a destination page) was added. `Supplier.location.destinationSlug` already exists
  for this; it was deliberately left as a follow-up rather than building it against
  zero real data to validate it with.
- **No supplier-specific enquiry/booking-request flow.** Suppliers are not bookable
  packages with availability; a visitor on `/partners` already has the business's own
  website/phone/WhatsApp directly, and Explore Pakistan's own `/contact` form covers
  the general case. Building a parallel enquiry pipeline before any real supplier
  exists would be speculative.
- **Render deployment, staging environment, production CORS/cookie verification, and
  the UI/UX redesign** — explicitly out of scope for this phase per the brief.

## Test/build results

- E2E (`playwright.admin.config.js`): **18/18 passing** against the real isolated
  stack (two consecutive clean runs; one run hit an unrelated, non-reproducing
  Playwright click-stability timeout, confirmed transient on retry).
- Backend (`server`, `npm test`): **656/662 passing** — the 6 "failures" were a single
  Windows-only forked-worker crash (exit code `0xC0000005`) on a different, unrelated
  file each run; every flagged file passes cleanly in isolation. This is the same
  pre-existing environment flake documented in Phase 11B/11C, not a regression.
- Frontend (`npx vitest run`): **294/295 passing** when run alone (not contending with
  the backend suite for CPU/memory) — the one failure is also a different unrelated
  file each run, same flake pattern.
- `npx vite build`: clean (pre-existing 700KB chunk-size warning only).
- `npm audit` (root and `server/`): 0 vulnerabilities, both.

## Recommended next phase

Given deployment and the UI/UX redesign are both explicitly deferred, the highest-value
next step is **not more code** — it is the external, human task of actually contacting
a first handful of the 11 researched leads (or any new business), confirming their
details directly, and having an admin record and approve the result through the admin
UI now built for exactly that. Only once at least one real `Supplier` exists does it
make sense to build destination/package cross-linking, since there would finally be
real data to validate that integration against. After that, Render deployment and the
UI/UX redesign remain the two deferred phases waiting behind this one.
