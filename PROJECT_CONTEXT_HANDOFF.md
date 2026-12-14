# Explore Pakistan — Project Context Handoff

**Prepared**: 2026-12-14. **Last updated**: 2026-12-14 (after three post-handoff
housekeeping/hardening commits — see §16). **Purpose**: let another engineer, or
ChatGPT acting as an engineering collaborator, pick up this project without the prior
chat history.

**Labeling convention used throughout this document**:
- **VERIFIED** — confirmed this session by reading the actual source, running a command,
  or running tests/build myself.
- **DOCUMENTED** — stated in a `docs/PHASE_*` file but not independently re-verified this
  session.
- **INFERRED** — a reasonable conclusion from evidence, not stated outright anywhere.
- **UNKNOWN** — genuinely not determinable from the repository as it stands.

---

## 1. Executive overview

Explore Pakistan is a MERN-stack (Mongo/Express/React/Node) travel-information and
marketplace-lead site for Pakistan. It is **not** a booking engine: it never takes
payments for tours, never holds inventory, and never confirms a reservation on anyone's
behalf. Its real functions are: destination/package information with sourced pricing,
a trip planner, an AI concierge, booking *inquiries* and supplier *enquiries* that are
forwarded to a human admin (not auto-confirmed), a public supplier marketplace built
from research leads (never claimed as "verified" unless explicitly marked so), and — as
of Phase 13 — real, paid account memberships with server-enforced entitlements.

This ethos — **never fabricate businesses, prices, licences, bookings, quotations,
reviews, contact details, or payment confirmations** — is the single most important
constraint governing every phase. It is referenced explicitly in nearly every
`docs/PHASE_*_AUDIT.md` file and must not be weakened by any future phase.

## 2. Technology stack (VERIFIED, from `package.json` / `server/package.json`)

**Frontend** (repo root):
- React 18.3.1, React Router (`react-router-dom`) 7.18.7
- Vite 6.4.5 (build/dev server), Vitest 5.1.2 + `@testing-library/react` 16.3.3 + jsdom 31 (unit/component tests)
- `framer-motion` 11, `lucide-react` 0.460 (icons), Bootstrap 5.3.3 (CSS only, no JS bundle used)
- Playwright 1.66 (E2E, separate from Vitest)
- No Redux/Zustand/etc. — state is React context + `usePersistentState` (localStorage-backed hook) + server fetches. **This is a deliberate, repeatedly-reaffirmed choice** — do not introduce a state-management library without a documented reason.

**Backend** (`server/`):
- Node >=20.19.0, Express 4.21.2, Mongoose 9.13.4 (upgraded from 8.x in the commit tagged `e8d33b8` specifically to resolve a `mongodb` driver CVE chain — see §15)
- `express-session` 1.19 + `connect-mongo` 6 (session store), `csrf-csrf` 4.1 (double-submit CSRF), `argon2` 0.45 (password hashing), `helmet` 8, `cors` 2.8, `express-rate-limit` 7.4
- `zod` 4.6 (request validation), `resend` 6.42 (email, optional/real), `cloudinary` 2.11 (image upload, optional), `groq-sdk` 1.6 (AI concierge, optional)
- `mongodb-memory-server` 12 + `supertest` 7 (backend test infra)

**Build/test commands** (VERIFIED by running them this session):
- Frontend: `npm run build` (Vite), `npm test` / `npx vitest run` (unit), `npx playwright test` / `npx playwright test --config=playwright.admin.config.js` (E2E)
- Backend: `cd server && npm test` / `npx vitest run`

## 3. Repository structure

```
src/                      # Frontend — single-file-heavy React app
  main.jsx                # ~6,450 lines: nearly every page component, the AppProvider
                           # context, routing (<Routes> at the bottom), and most hooks
  admin/                  # Separate admin SPA, rendered by main.jsx's AppShell at /admin/*
    pages/, components/, context/, layouts/, hooks/
  data/                   # Static domain data: destinations, packages, content, membership plans
  services/api/           # One file per backend module: thin fetch wrappers (apiFetch/mutateWithCsrf)
  utils/                  # Pure domain logic (e.g. memberPrice, getPlan)
  hooks/                  # Shared hooks (usePersistentState, etc.)
  *.test.jsx              # Component tests, co-located at src/ root and under admin/pages/

server/
  src/
    app.js                # Express app factory: middleware order, route mounting
    server.js             # Entrypoint (binds the port)
    config/env.js         # Central env var loader; SESSION_SECRET is the only hard-required var
    middleware/           # requestId, errorHandler, session, csrf, validate, auth, rate-limit
    modules/<name>/       # One folder per domain: *.model.js, *.controller.js, *.routes.js, *.validation.js, *.service.js (where needed)
    services/             # Cross-module abstractions: email/, payments/, ai/, images/
    scripts/              # seed.js, migrateStories.js, createAdmin.js, e2eSeedUsers.js
  tests/                  # One *.api.test.js (or similar) per module, Vitest + mongodb-memory-server

e2e/                      # Playwright specs
  admin/                  # Self-contained suite: globalSetup.js spins up ephemeral Mongo+backend+frontend
  (root)                  # Google Maps smoke tests, assume a dev server is already running

docs/                     # Every phase's audit/completion doc, plus cross-cutting docs
  ROADMAP.md              # Canonical phase list (created Phase 13; see §12)
  research/PHASE_10J/     # Supplier research CSVs — NEVER seed data, see §11
```

**Module responsibility boundary (VERIFIED, consistently followed)**: frontend code
never imports backend code or vice versa — they are two separate Node workspaces with
their own `package.json`/`node_modules`. Shared vocabulary (e.g. `MEMBERSHIP_PLAN_IDS`)
is **deliberately duplicated** in each workspace rather than cross-imported (see
`server/src/modules/memberships/membership.model.js`'s own comment acknowledging this
and the pre-existing precedent in `server/src/modules/packages/package.model.js`'s
`MEMBERSHIP_PLAN_IDS`). **Do not "fix" this by adding a cross-workspace import** — it is
a repeatedly-reaffirmed convention, not an oversight.

## 4. Frontend architecture

- **`src/main.jsx`** holds the `AppProvider` context (auth user, profile, membership
  data, preferences, notifications), nearly every page component, and the top-level
  `<Routes>`. This is unusual by modern standards (most apps split this across many
  files) but is the established, repeatedly-extended pattern for this project — **do
  not split it into many files as an unrequested refactor**; phases have consistently
  added to it in place.
- **Public routes** (confirmed from the live `<Routes>` block, `src/main.jsx:6405-6428`):
  `/`, `/explore`, `/destinations/:id`, `/packages`, `/map`, `/plan`, `/plan/:tripId`,
  `/concierge`, `/quiz`, `/compare`, `/saved`, `/stories`, `/stories/:id`, `/partners`,
  `/toolkit`, `/membership`, `/account`, `/verify-email`, `/reset-password`, `/about`,
  `/faq`, `/contact`, `/credits`, plus a catch-all 404.
  `/admin/*` is rendered separately via `AdminApp` (see `src/admin/AdminApp.jsx`), gated
  client-side by `RequireAdmin` — **UX-only**; every admin API call is independently
  re-checked server-side (`authenticate` + `authorize('admin')`).
- **State/persistence model**:
  - Server-authoritative: auth session (cookie), trips, favorites, reviews, booking
    requests, supplier enquiries, **memberships/payments (Phase 13)**.
  - Client-local only (`usePersistentState`, i.e. localStorage): **collections** (no
    backend at all — see §9), UI preferences, ambient-sound toggle.
  - As of Phase 13, membership is **no longer** client-local — `membershipData` is
    fetched from `GET /api/v1/memberships/me` and refreshed via `refreshMembership()`;
    a guest or not-yet-resolved fetch is always treated as the free Explorer plan, never
    an optimistic paid-tier guess.
- **API clients** (`src/services/api/*.js`): one file per backend module, each a thin
  wrapper over `apiFetch`/`mutateWithCsrf` (in `client.js`/`csrf.js`), which unwrap the
  backend's `{success, message, data|errors}` envelope and throw a typed `ApiError` on
  failure. `mutateWithCsrf` always fetches a fresh CSRF token immediately before the
  mutating call (session-id-bound tokens can go stale across login/logout).

## 5. Backend architecture

- **Module pattern** (consistent across every `server/src/modules/<name>/`):
  `<name>.model.js` (Mongoose schema + any enum constants), `<name>.validation.js` (Zod
  schemas, `.strict()` on most write bodies), `<name>.controller.js` (`asyncHandler`-
  wrapped handlers, calling `ok(res, data, message?, status?)` from `utils/apiResponse.js`
  on success — errors are thrown as `ApiError(status, message)` and caught centrally),
  `<name>.routes.js` (wires `authenticate`/`authorize`/CSRF/validation middleware per
  route). Some modules add `<name>.service.js` for logic shared across controllers
  (e.g. `membership.service.js`'s `assertTripLimit`).
- **Auth**: `express-session` + `connect-mongo`, `argon2id` password hashing,
  session-id regeneration on login (fixation protection), double-submit CSRF
  (`csrf-csrf`) on every mutating route. Roles are `traveler`/`admin` on the `User`
  model (`server/src/modules/users/user.model.js`) — **membership is deliberately a
  separate concept from auth role**, per Phase 13's brief.
- **Validation**: Zod, almost always `.strict()` so an unexpected field is rejected
  rather than silently ignored.
- **Audit logging**: `AuditLog` model (`server/src/modules/admin/auditLog.model.js`),
  written via `recordAuditLog(req, {...})` for a request-driven action, or directly via
  `AuditLog.create(...)` for a webhook/system-driven one (no `req.user` to attribute
  to) — see `membership.controller.js`'s `recordSystemAuditLog`.
- **Idempotency**: `Idempotency-Key`-header pattern, consistent across `BookingRequest`,
  `SupplierEnquiry`, and `Payment` — replaying the same key for the same user returns
  the original record untouched rather than creating a duplicate.
- **"Write-and-move-on" side effects**: email sends and notifications never roll back a
  real state change on failure — a `safeSendEmail` helper (re-implemented per-module,
  not shared) catches and logs a send failure. The one deliberate exception is the
  supplier-enquiry notify-supplier action, where a real provider failure surfaces as a
  500 because an admin is relying on its result.
- **External provider abstraction pattern** (email and payments both follow this):
  an interface file (documents the contract), a mock provider (dev/test-only, refused
  in production unless nothing real is configured, with a loud console warning), one
  or more real adapters, and an `index.js` selector that picks the first fully-
  configured real provider or falls back to mock.
- **Rate limiting**: `express-rate-limit`, a general `/api` limiter in `app.js` plus
  stricter per-route limiters (auth, concierge, review submission) — tests skip the
  stricter limiters via an `env.nodeEnv === 'test'` check rather than sharing a limiter
  store across unrelated tests.

## 6. Database schema (Mongoose models, VERIFIED list)

| Model | File | Key fields / notes |
|---|---|---|
| `User` | `users/user.model.js` | `role` (traveler/admin), `accountStatus`, auth fields. No membership field — see §9. |
| `Destination`, `Package` | `destinations/`, `packages/` | Sourced data; `Package.membershipEligibility` references a locally-duplicated `MEMBERSHIP_PLAN_IDS` enum. |
| `Story` | `stories/story.model.js` | |
| `Trip` | `trips/trip.model.js` | Real server persistence; trip-count limit enforced here as of Phase 13 (see §9). |
| `Favorite` | `favorites/favorite.model.js` | |
| `Review` | `reviews/review.model.js` | Moderation statuses. |
| `BookingRequest` | `booking-requests/bookingRequest.model.js` | Package-centric inquiry; has a legitimate `confirmed` status because `Package` carries a sourced price. |
| `SupplierEnquiry` | `supplier-enquiries/supplierEnquiry.model.js` | Supplier-centric enquiry; **deliberately has no `confirmed` status** — `Supplier` has no sourced price/availability. |
| `Supplier` | `suppliers/supplier.model.js` | Marketplace entry; own honest verification-status fields, independent of `SourceEvidence`'s accessibility fields. |
| `SourceEvidence` | `evidence/sourceEvidence.model.js` | Research-provenance records; mirrors `docs/research/PHASE_10J/source_register.csv`'s vocabulary. |
| `Notification` | `notifications/notification.model.js` | `NOTIFICATION_TYPE_IDS` enum, extended every phase that adds a notifiable event. |
| `AuditLog` | `admin/auditLog.model.js` | |
| `Membership` | `memberships/membership.model.js` | **New, Phase 13.** One row per user = current entitlement (`planId`, `status`, `startedAt`, `expiresAt`, `lastPaymentId`). No row (or a lapsed one) = Explorer (free); there is deliberately no row for Explorer itself. |
| `Payment` | `memberships/payment.model.js` | **New, Phase 13.** Append-only history. Sparse-unique indexes on `providerOrderId`/`providerTransactionId` (duplicate-webhook protection), partial-unique on `(userId, idempotencyKey)`, `events[]` audit trail. |

No ORM-level foreign-key enforcement (Mongoose) — ownership checks are done explicitly
in controllers (e.g. a cross-user `Trip`/`Payment`/`SupplierEnquiry` lookup is a 404, not
a 403, consistently, so a resource's existence is never leaked to a non-owner either).

## 7. API architecture

All routes are mounted under `/api/v1/` in `server/src/app.js` (VERIFIED, full list):
`health`, `destinations`, `packages`, `auth`, `users`, `trips`, `favorites`, `stories`,
`admin`, `booking-requests`, `notifications`, `reviews`, `concierge`, `suppliers`,
`supplier-enquiries`, `memberships`.

Response envelope (`server/src/utils/apiResponse.js`, consumed by `apiFetch`):
`{ success: boolean, message?: string, data?: any, errors?: [...] }`.

**Membership/payment endpoints** (Phase 13, customer-facing, all under `authenticate`
except the webhook):
- `GET /memberships/me` — current plan + membership (or Explorer default)
- `POST /memberships/checkout` — CSRF + Zod-validated, idempotency-key aware
- `GET /memberships/payments/:id` — cross-user access is 404
- `POST /memberships/payments/:id/verify` — explicit server-to-server status check
- `POST /memberships/webhook/:provider` — **the one unauthenticated, non-CSRF route in
  this router**, registered *before* `.use(authenticate)` in `membership.routes.js`,
  since a provider's webhook has no browser session; it authenticates itself via the
  adapter's own signature check instead.

**Admin membership endpoints** (under `/admin`, `authenticate` + `authorize('admin')`):
`GET /admin/memberships`, `GET /admin/payments`, `GET /admin/payments/:id`,
`POST /admin/payments/:id/refund` (CSRF-protected).

## 8. Authentication and security architecture

See `docs/AUTHENTICATION.md` and `docs/SECURITY.md` for full detail (DOCUMENTED, largely
still accurate — but see the contradiction noted in §15). Summary:

- Session cookie (`httpOnly`, `secure` in production), `express-session` +
  `connect-mongo`. `SESSION_SECRET` is the only env var the server refuses to start
  without (`server/src/config/env.js`).
- CSRF: double-submit cookie pattern (`csrf-csrf`), required on every mutating
  `/auth/*`, `/users/*`, and every other module's write routes except the payment
  webhook.
- CORS: explicit origin allowlist (`FRONTEND_ORIGINS`), `credentials: true`; rejecting
  an unlisted origin currently surfaces as a plain 500 rather than a clean 403 (a known,
  pre-Phase-5 rough edge, documented, not fixed by any phase since).
- Password hashing: `argon2id`.
- **Open deployment question, unresolved by any phase**: if the frontend (Netlify) and
  backend (Render) end up on different registrable domains, the session cookie's
  `SameSite=Lax` default will not work across them — `docs/AUTHENTICATION.md`'s "Cookie
  and domain assumptions" section names this explicitly. This is a real **Phase 15
  prerequisite**, not yet resolved.

## 9. External integrations and their configuration

| Integration | Required env vars | Behavior when unset |
|---|---|---|
| MongoDB | `MONGODB_URI` | `/health/live` works; `/health/ready` and all data routes return 503. |
| Email (Resend) | `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM` (both) | Falls back to a mock provider (logs instead of sending); warns in production. |
| Image upload (Cloudinary) | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (all three) | Upload endpoint returns 503; local WebP images / pasted URLs unaffected. |
| AI concierge (Groq) | `GROQ_API_KEY` (+ optional `GROQ_MODEL`, `GROQ_TIMEOUT_MS`) | `/concierge/chat` returns 503; nothing else depends on it. |
| **Payments — PayFast** | `PAYFAST_BASE_URL`, `PAYFAST_MERCHANT_ID`, `PAYFAST_SECURED_KEY` | Checked first; falls through to Safepay, then mock. |
| **Payments — Safepay** | `SAFEPAY_API_KEY`, `SAFEPAY_SECRET_KEY`, `SAFEPAY_WEBHOOK_SECRET`, `SAFEPAY_ENV` | Checked second. |
| Google Maps (frontend) | `VITE_GOOGLE_MAPS_API_KEY` (+ optional `VITE_GOOGLE_MAPS_MAP_ID` for vector/3D) | Falls back to a destination list with "Open in Google Maps" links. |

**No real credentials for PayFast or Safepay exist anywhere in this repository or were
available during Phase 13** (confirmed with the user directly). Both adapters were
built from third-party evidence, not an official verified protocol reference — see §13.

## 10. AI concierge and Google Maps (DOCUMENTED, not re-verified this session)

- **Concierge**: `server/src/modules/concierge/` (controller/service/validation/
  `contextManager.js`/`tools/`), `server/src/services/ai/` (provider abstraction:
  `aiProvider.js` interface, `groqProvider.js` real adapter, `unconfiguredProvider.js`
  fallback, `providerBudget.js`). Bounded conversational memory, database-grounded
  tools, structured itinerary generation — built incrementally across Phase 10's
  sub-commits (`50eacf1` Groq foundation → `4f695fc` DB-grounded tools → `f202642`
  bounded memory → `4ab5263` structured itineraries → `82e3cea` frontend integration →
  `e5034f6` security/reliability hardening). No authentication required on this
  endpoint (brief-specified); every call is treated as a paid provider request and
  rate-limited accordingly. **F-5 from Phase 10I**: no `GROQ_API_KEY` was configured in
  that audit's environment, so the real AI response path was never exercised live —
  this should be re-verified with a real key before relying on it for any later
  acceptance testing.
- **Maps**: raster by default, optional vector/3D rendering via `VITE_GOOGLE_MAPS_MAP_ID`
  (Phase 10H). Falls back to a plain destination list with direct "Open in Google Maps"
  links if the interactive map can't load — verified behavior per Phase 10H's own audit,
  not re-verified this session.

## 11. Supplier marketplace and research-data policy

- **`Supplier`** model has no price, availability, or slug field — by design, so there
  is never an honest basis for treating a supplier listing as a bookable, priced
  offering.
- **Research CSVs** (`docs/research/PHASE_10J/*.csv`) — supplier leads, source register,
  competitor matrix, accommodation rates, restaurant menus, tour quotations — are
  **never used as seed data**. `SourceEvidence`'s `SOURCE_TYPE_IDS` enum mirrors the
  CSVs' own `source_category` vocabulary specifically so a *future, explicit* import of
  that research keeps its original classification rather than being forced into an
  invented one — but no such import has happened; these CSVs remain research artifacts,
  not live data, as of this handoff (DOCUMENTED, consistent with the "0 real published
  suppliers in any environment" note in `docs/PHASE_12_AUDIT.md`).
- **Supplier enquiries never become bookings.** `SupplierEnquiry`'s status enum
  (`pending → acknowledged → supplier_contacted → closed`, or `cancelled`) has no
  `confirmed` state anywhere, structurally, unlike `BookingRequest`.
- Supplier notification (emailing a real third-party business) is an **explicit,
  one-at-a-time admin action**, never automatic on enquiry creation.

## 12. Complete phase history

### Numbering note (preserve this)
A commit originally labeled "Phase 12" (public supplier read path, `/partners` page) was
later recognized as actually the fourth milestone of the Phase 11 supplier-foundation
series, and was renamed to **Phase 11D** in the docs (`docs/PHASE_11D_AUDIT.md`'s own
note explains this). The genuine Phase 12 is "Supplier Enquiries & Booking Workflows."
**Do not reintroduce the old numbering or re-litigate this correction.**

| Phase | Title | Status | Audit doc | Key commit(s) |
|---|---|---|---|---|
| 0 | Repository baseline | Complete | `docs/PROJECT_AUDIT.md` | (pre-dates visible log) |
| 1–4 | Frontend modularization, Express foundation, Mongo models/APIs, frontend wired to real APIs | Complete | `docs/IMPLEMENTATION_PROGRESS.md` | — |
| 5 | Production-quality authentication | Complete | `docs/IMPLEMENTATION_PROGRESS.md`, `docs/AUTHENTICATION.md` | — |
| 6 | Persistent trip planner and favourites | Complete | `docs/PHASE_6_AUDIT.md` | — |
| 7 | Admin dashboard and content management | Complete | `docs/PHASE_7_AUDIT.md` | — |
| 8 | Booking inquiry and management | Complete | `docs/PHASE_8_AUDIT.md` | — |
| 9 | Destination reviews and community features | Complete | `docs/PHASE_9_AUDIT.md` | `40695dc`, `1c42f3a` |
| 10 (10A–10G) | AI concierge / LLM integration | Complete | `docs/PHASE_10_AUDIT.md` | `50eacf1`…`e5034f6` |
| — | README update for MERN architecture | — | — | `9fd855b` |
| 10H | Google Maps integration | Complete | `docs/PHASE_10H_AUDIT.md`, `docs/PHASE_10H_COMPLETE.md` | `cb3f4ce`, `a24289b`, `a27e01e` (QA evidence committed later, see §16: `88d6fa9`) |
| 10J | Supplier/marketplace research (CSVs) | Complete (research only) | `docs/PHASE_10J_RESEARCH.md` + 4 follow-up data-hygiene commits | `e6f6385`, `ad13412`, `2fa1804`, `10c1725` |
| 10I | Full-system regression & readiness audit | Complete | `docs/PHASE_10I_AUDIT.md` | `df85a21` |
| 11D | Marketplace supply & readiness (supplier model, evidence, admin supplier UI, mongoose upgrade) | Complete | `docs/PHASE_11D_AUDIT.md` | `e8d33b8`, `f132cda` |
| — | Admin supplier-workflow E2E tests | Complete | — | `d5e6ed1` |
| — | First public supplier read path, `/partners` | Complete | — | `02f6db1` |
| 11E | Trip planner road distance / fuel-cost estimation | Complete | `docs/PHASE_11E_AUDIT.md` | `408c4ac` |
| 12 | Supplier enquiries & booking workflows | Complete | `docs/PHASE_12_AUDIT.md` | `4060952` |
| **13** | **Real membership, entitlements & monetization** | **Complete, with explicitly documented external blockers (§13)** | `docs/PHASE_13_AUDIT.md` | `87673d1` |
| 14 | UI/UX redesign | **Not started.** Scope beyond the title is UNKNOWN — no phase document defines it further than "UI/UX redesign." | — | — |
| 15 | Deployment / launch | **Not started.** Scope beyond the title is UNKNOWN. Known prerequisites: resolve the Netlify/Render cookie-domain question (§8), decide real PayFast/Safepay go-live (§13). | — | — |

Each completed phase's audit document contains, per phase: objective, milestones,
implementation detail, exact files touched, DB/API changes, tests, and explicit
exclusions — this handoff summarizes rather than duplicates them. **Read the specific
phase's audit doc before touching its area of the codebase.**

## 13. Phase 13 in detail — real membership, entitlements & monetization

**What's implemented and tested (VERIFIED this session — see §16 for exact test
counts):**
- `Membership`/`Payment` models (§6), payment-provider adapter boundary
  (`server/src/services/payments/`: `paymentProvider.js` interface, `mockProvider.js`,
  `payfastProvider.js`, `safepayProvider.js`, `index.js` selector +
  `isRealPaymentProviderConfigured()`).
- Checkout (`POST /memberships/checkout`) → provider session → return/cancel redirect
  to `/membership?checkout=return&paymentId=...` → either a provider webhook
  (`POST /memberships/webhook/:provider`) or the explicit verify route
  (`POST /memberships/payments/:id/verify`) → `finalizePaymentCompleted` (the one
  function allowed to mark a payment completed and activate a membership — called from
  both paths, idempotent, backstopped by the `Payment` schema's sparse-unique indexes).
- Trip-limit enforcement: `membership.service.js`'s `assertTripLimit`, called from
  `trip.controller.js`'s `createTrip`, `duplicateTrip`, and per-item inside
  `importTrips`'s loop.
- Admin: membership/payment listing, payment detail, refund-recording
  (`POST /admin/payments/:id/refund`) — **this never calls a real provider refund API**;
  it only records that a refund happened elsewhere and immediately ends the membership
  (no proration).
- Frontend: `MembershipPage` (real checkout flow, `submitPaymentRedirectForm` helper for
  providers needing a POST-redirect checkout, a `returnBanner` for the provider-return
  flow), `AccountPage` wiring, admin `MembershipsPage`/`PaymentsPage`/
  `PaymentDetailPage`, FAQ rewrite (`src/data/content.js`).

**Explicitly preserved safeguards (do not weaken these in any future phase):**
- The mock provider is dev/test-only; refused in production unless nothing real is
  configured (and then it logs a loud warning, never a silent fallback).
- `payfastProvider.js`'s `parseWebhookEvent` **always throws** (no confirmed signature
  algorithm was found in any source) and its `verifyPayment` **always returns
  `'pending'`** — this is deliberate, fail-closed, and means PayFast **cannot complete a
  real payment in this codebase as shipped**, by design, until a human with real
  credentials corrects it against PayFast's actual integration guide.
- `safepayProvider.js` does implement HMAC-SHA256 webhook signature verification
  (`crypto.timingSafeEqual`), since more of its contract was independently confirmed —
  but it has **never been exercised against a real sandbox**; the assumed SHA-256
  algorithm and one of two possibly-conflicting order-creation endpoints
  (`/order/payments/v3/` vs `/order/v1/init`) are unverified.
- Production checkout returns an honest `503` ("payment provider not configured") when
  no real provider is set up — it never silently uses the mock provider in production.
- Memberships are **one-time annual payments**. There is no `autoRenew` field anywhere
  and no renewal automation — renewing means paying again next year. This was an
  explicit brief requirement ("do not enable automatic renewal without explicit customer
  consent and verified provider support").
- **Collections have no server-side persistence at all** (still `usePersistentState`
  only) — so collection *limits* are not and cannot yet be server-enforced; only trip
  limits are. This is a named, deliberate scope boundary, not an oversight.
- The 5%/10% "member savings" figures are a **display-only calculation**
  (`memberPrice()` in `src/utils/domain.js`) — there is no established partner-discount
  agreement with any supplier or package operator anywhere in this system's data, so no
  real redemption code was added.

## 14. Important architectural agreements and rejected alternatives

- **No cross-workspace imports between frontend and backend** — shared vocabulary is
  duplicated per-workspace on purpose (§3).
- **No new state-management library** — React context + localStorage-backed hooks +
  server fetches has been the pattern since Phase 1; nothing since has needed more.
- **External providers are always behind an interface + mock + real-adapter + selector**
  pattern (email, then payments) — this is the template to follow for any *future*
  external integration (SMS, analytics, etc.), not something to replace with a
  different pattern.
- **Ownership checks are always 404, never 403, for a resource that exists but isn't
  the caller's** — consistent across `Trip`, `BookingRequest`, `SupplierEnquiry`,
  `Payment` — so existence is never leaked to a non-owner.
- **Supplier enquiries are structurally forbidden from reaching a "confirmed" state** —
  this is enforced by the enum itself having no such value, not by convention, so a
  future change cannot accidentally reach for `BookingRequest`'s legitimate `confirmed`
  status for a supplier with no real pricing behind it.
- **Research data is never seed data** without an explicit, separate import decision —
  the Phase 10J CSVs exist purely as sourced research, kept apart from any live
  collection.
- **A payment or membership status is never advanced to "completed"/"active" by
  anything other than a provider's own confirmed signal** (webhook signature check or
  explicit server-to-server verify) — this is the core Phase 13 safeguard and the reason
  the PayFast adapter is deliberately non-functional rather than loosely "good enough."
- **`main.jsx`'s single-large-file structure is intentional**, not legacy debt to clean
  up uninvited.

## 15. Known bugs, limitations, technical debt and documentation contradictions

- ~~**Documentation/implementation contradiction (found this session)**: `docs/SECURITY.md`'s
  "Known limitations" section still says *"Membership trip-count limits... are enforced
  only in the frontend... there is no server-side cap"*...~~ **CORRECTED in Phase 13B**
  (`docs/PHASE_13B_AUDIT.md` §5) — the bullet now accurately describes
  `assertTripLimit`'s real server-side enforcement, and explicitly states collection
  limits remain frontend-only (no backend persistence exists for them).
- ~~**`docs/DEPLOYMENT.md`'s environment-variable table predates Phase 13**...~~
  **CORRECTED in Phase 13B** (`docs/PHASE_13B_AUDIT.md` §6) — the table now lists
  `PAYFAST_*`/`SAFEPAY_*`, with a new section explaining provider selection,
  production fallback behavior, and that neither adapter is verified against a real
  sandbox.
- **F-1 (Phase 10I, Critical) — vulnerable `mongodb` driver via old Mongoose** — **RESOLVED**:
  `mongoose` is now 9.13.4 (VERIFIED in `server/package.json`); `npm audit --omit=dev`
  in both workspaces returned **0 vulnerabilities** (VERIFIED this session, Phase 13's
  own verification step).
- **F-2 (Phase 10I, High) — intermittent native worker crash on Windows during the
  backend Vitest suite** — **still present**, reproduced again this session (exit code
  `3221226505` / `0xC0000005`) on a full `npx vitest run` in `server/`; every affected
  file passes cleanly in isolation. Not a real test failure — a known Windows/
  `mongodb-memory-server` interaction. Not yet fixed by any phase; consider running
  backend CI on Linux as the more reliable source of truth.
- ~~**New flake-shaped finding this session, not yet root-caused**: running the
  *entire* `playwright.admin.config.js` E2E suite together produced a failure (not a
  crash — an element-not-found/timeout) in `e2e/admin/supplierEnquiries.spec.js`...~~
  **RESOLVED in Phase 13B** (`docs/PHASE_13B_AUDIT.md`): root cause was the general
  `/api` rate limiter in `server/src/app.js` (300 req/15 min) never having the
  test-environment skip that every other rate limiter in this codebase already has —
  confirmed directly via a temporary diagnostic log showing real `429`s on
  `/auth/me`/`/destinations`/`/packages` right as the failing spec started. Fixed by
  adding `skip: () => env.nodeEnv === 'test'`, consistent with the existing
  `authLimiter`/concierge/review-limiter convention. Full admin E2E suite now passes
  22/22 on two consecutive runs.
- **F-3/F-4 (Phase 10I, low-severity, unresolved, non-blocking)**: no route-level
  code-splitting (frontend bundle is ~860 KB minified, confirmed again this session via
  `npx vite build`'s own warning); "featured destinations" query has no explicit
  `.limit()` (not a real risk at today's catalogue size).
- **F-6 / open deployment question**: `SameSite=Lax` session cookie assumes a same-
  registrable-site deployment; Netlify (frontend) + Render (backend) are different
  registrable domains — **a real Phase 15 prerequisite**, not resolved by any phase.
- **No account lockout beyond per-IP rate limiting, no MFA, no email-change flow, no
  real account-deletion endpoint** (all DOCUMENTED in `docs/SECURITY.md`, unchanged
  since Phase 5 — not re-verified this session but no evidence found of change).
- **PayFast/Safepay protocols are unverified against any live sandbox** (§13) — the
  single largest open engineering risk carried into any future phase that wants real
  membership payments to actually work.

## 16. Git and working-tree state

### State as originally written (VERIFIED at Phase 13's completion, now historical)

- **Current branch**: `master` (local name; pushes to the GitHub remote's `main`).
- **Local HEAD**: `87673d1e83a9a2292d74e101716f4919bf34c3f6`
- **Remote `origin/main`**: `87673d1e83a9a2292d74e101716f4919bf34c3f6` — **identical to
  local HEAD**. Nothing is ahead or behind.
- **Uncommitted/untracked files present in the working tree** (pre-existing, not part of
  any phase's active work, left untouched by Phase 13's commit on purpose):
  - `artifacts/` (untracked directory — appears to hold screenshots/output from an
    earlier phase's manual verification; never committed)
  - `docs/PHASE_9_AUDIT.md`, `docs/PHASE_10_AUDIT.md`, `docs/PHASE_10H_AUDIT.md`
    (untracked — these phase docs exist in the working tree and are referenced by later
    phases' docs, but were apparently never `git add`-ed in their own phase's commit).
  - **No other modified or staged files exist.** `git status --porcelain` returns only
    the four items above.
- **Recommendation (as originally written)**: these three untracked audit docs should
  be committed (they are real, referenced documentation, not drafts) in their own small
  housekeeping commit — but that is a decision for whoever picks this up next, not
  something this audit changed.

**All four of the untracked items named above have since been resolved** — see the
three commits below. This original state is preserved here as the historical record of
what Phase 13 itself left behind; it no longer describes the repository's current
state (see "Current verified state" at the end of this section).

### Post-handoff housekeeping and hardening (VERIFIED, three follow-up commits)

Three separate, focused passes followed this handoff, each its own commit, each
reviewed and pushed only after explicit user authorization:

| Commit | Title | What it resolved |
|---|---|---|
| `240ddb18274e36ba1ff6835d04b02f3090fcfeef` | fix(phase-13b): harden E2E tests and reconcile documentation | Root-caused and fixed the admin E2E suite's `supplierEnquiries.spec.js` instability (general `/api` rate limiter missing the test-environment skip every other limiter already had); corrected `docs/SECURITY.md`'s stale trip-limit claim; added Phase 13's `PAYFAST_*`/`SAFEPAY_*` vars to `docs/DEPLOYMENT.md`. Full detail: `docs/PHASE_13B_AUDIT.md`. |
| `1e081698f6e2be6ee95e498ff8132a0969c28427` | docs: add missing Phase 9 and Phase 10 audit documents | Committed `docs/PHASE_9_AUDIT.md`, `docs/PHASE_10_AUDIT.md`, `docs/PHASE_10H_AUDIT.md` as pure additions (2,205 insertions, 0 modifications) — these were legitimate, complete, already-referenced documents that had simply never been `git add`-ed. |
| `88d6fa962af83ac199d69cfda81f2b132d88b735` | docs(phase-10h): preserve Google Maps QA evidence | Committed the full `artifacts/` directory (29 PNG screenshots, ~14 MB, unchanged) — the historical Phase 10H browser-verification evidence that `docs/PHASE_10H_COMPLETE.md`'s verification table cites by exact filename for its Google Maps completion claims (base-map/overlay toggles, 3D perspective, fullscreen, destination selection, mobile layout, the auth-failure fallback). Decision basis and full inventory: `docs/ARTIFACTS_RETENTION_AUDIT.md` (itself deliberately left uncommitted — see below). GitHub: <https://github.com/ebbad-dev/Explore-Pakistan-/commit/88d6fa962af83ac199d69cfda81f2b132d88b735>. |

**`artifacts/phase-10h-browser-verification/` (5 files) and `artifacts/phase-10h-map-
layers/` (24 files) are now permanent, tracked, committed historical QA evidence** —
not a local-only or external artifact. Anyone who clones this repository now has the
same evidence `docs/PHASE_10H_COMPLETE.md` cites, rather than a document pointing at
files that only existed in one working copy.

### Current verified state (VERIFIED, this update)

- **Current branch**: `master` (local name; tracks `origin/main` via a configured
  upstream — confirmed with `git branch -vv`, not merely assumed from matching names).
- **Local HEAD**: `88d6fa962af83ac199d69cfda81f2b132d88b735`
- **Remote `origin/main`**: `88d6fa962af83ac199d69cfda81f2b132d88b735` — **identical to
  local HEAD**, confirmed via a fresh `git fetch origin` immediately before this update.
- **`artifacts/` is now tracked.** **`docs/PHASE_9_AUDIT.md`, `docs/PHASE_10_AUDIT.md`,
  and `docs/PHASE_10H_AUDIT.md` are now tracked.** None of the four items the original
  §16 named as untracked remain untracked today.
- **The one remaining untracked file**: `docs/ARTIFACTS_RETENTION_AUDIT.md` — the
  retention-decision report that justified committing `artifacts/` above. It was
  **deliberately** left uncommitted and untouched per explicit instruction when it was
  written, and remains so as of this update. `git status --porcelain` returns only this
  one line.
- No other modified, staged, or unexpected file exists in the working tree.

## 17. Test/build health (this session's own verification, Phase 13's regression pass)

| Suite | Result | Command |
|---|---|---|
| Backend unit/integration (Vitest) | **727/727 passing** on a clean run (two files hit the known Windows worker-crash flake on one combined run; both pass 100% in isolation) | `cd server && npx vitest run` |
| Frontend unit/component (Vitest) | **337/337 passing** | `npx vitest run` |
| Frontend production build | Clean; one chunk-size warning (~860 KB minified bundle, pre-existing, F-3) | `npx vite build` |
| New Phase 13 E2E spec | **2/2 passing** in isolation | `npx playwright test --config=playwright.admin.config.js e2e/admin/membership.spec.js` |
| Full admin E2E suite (5 spec files, 22 tests) | 20/22 passing on two consecutive full runs at the time — **superseded, see Phase 13B addendum below** | `npx playwright test --config=playwright.admin.config.js` |
| `npm audit --omit=dev` (root) | **0 vulnerabilities** | |
| `npm audit --omit=dev` (`server/`) | **0 vulnerabilities** | |

### Addendum — Phase 13B (2026-12-14)

The full admin E2E suite row above is superseded: the root cause was found and fixed
(see `docs/PHASE_13B_AUDIT.md`). Freshly re-run this pass: **22/22 passing**, twice in a
row. Backend full suite also re-run clean this pass: **711/711 passing**, zero
worker-crash flake. `docs/SECURITY.md` and `docs/DEPLOYMENT.md` were corrected — see
`docs/PHASE_13B_AUDIT.md` for full detail. This addendum does not alter the historical
record above it, which reflects Phase 13's own state at the time it was written.

No test was run against a production or shared database — all backend tests use
`mongodb-memory-server`; all E2E tests spin up their own ephemeral Mongo/backend/
frontend instances on dedicated ports (`e2e/admin/processRegistry.js`: frontend 5183,
backend 4410) and tear them down afterward.

## 18. Remaining-work tracker

### Pure engineering work (no external dependency)
| Item | Why it matters | Suggested owner |
|---|---|---|
| ~~Investigate the full-suite E2E flake in `supplierEnquiries.spec.js` (§15)~~ | **Done in Phase 13B** — root cause was the general rate limiter; fixed. | — |
| ~~Correct `docs/SECURITY.md`'s stale trip-limit claim (§15)~~ | **Done in Phase 13B.** | — |
| ~~Add Phase 13's `PAYFAST_*`/`SAFEPAY_*` vars to `docs/DEPLOYMENT.md`'s table~~ | **Done in Phase 13B.** | — |
| ~~Commit the three untracked phase audit docs + decide fate of `artifacts/` (§16)~~ | **Done.** Phase 9/10 audit docs committed at `1e08169`; `artifacts/` (Phase 10H QA evidence) committed at `88d6fa9` after a dedicated retention audit (`docs/ARTIFACTS_RETENTION_AUDIT.md`, itself intentionally left uncommitted). | — |
| Consider Linux CI for the backend suite, or pin an older `mongodb-memory-server` (F-2) | Test reliability | Backend engineer |
| Frontend code-splitting (F-3) | Bundle size / load time | Frontend engineer |

### Requires human decision, external credentials, or business verification
| Item | Blocker | Who must resolve it |
|---|---|---|
| Real PayFast sandbox credentials + verify/correct `payfastProvider.js` against PayFast's actual integration guide | No official protocol reference was obtainable; adapter is currently non-functional by design | Project owner (merchant account) + an engineer with those credentials |
| Real Safepay sandbox credentials + verify `safepayProvider.js`'s signature algorithm and order-creation endpoint | Never exercised against a live sandbox | Project owner + engineer |
| Decide whether to pursue PayFast, Safepay, or both for go-live | Business decision | Project owner |
| Netlify/Render cookie-domain resolution (§8, §15) | Architectural decision — same-domain reverse proxy vs. cross-domain cookie handling | Project owner + backend engineer, before Phase 15 |
| Turning any Phase 10J supplier research lead into a real, contacted, agreed `Supplier` record | Requires actually contacting real businesses | Project owner / business development, outside any codebase change |
| Collections backend (if collection limits are ever to be real) | Not built; a genuine new-feature decision, not a bug | Project owner (confirm it's wanted) + engineer |
| Partner-discount agreements (if "offers/redemption" are ever to be real) | No supplier/operator agreement exists | Project owner / business development |

### Phase 14 — UI/UX redesign
**Scope beyond the title is UNKNOWN** — no phase document defines objectives, pages in
scope, or design direction further than the name itself. Before starting, get (or
write) an actual brief; do not infer scope from the current UI's appearance.

### Phase 15 — Deployment / launch
**Scope beyond the title is UNKNOWN** in the same way, but its **prerequisites are
already documented** and should be resolved as part of this phase regardless of exact
scope: the cookie-domain question (§8), a real decision on payment-provider go-live
(§13), setting every production env var in `docs/DEPLOYMENT.md`'s checklist, and running
the full test suite + production build against a non-production database first.

## 19. Recommended next engineering milestone and rationale

Two reasonable paths, not a single forced choice:

1. **A short "Phase 13B" hardening pass** — fix the documented contradictions (§15),
   investigate the E2E flake, and attempt real PayFast/Safepay sandbox verification if
   credentials become available — before moving on. This is the lower-risk path: it
   closes out Phase 13's loose ends while they're fresh, rather than letting them become
   stale "known issues" the way Phase 10I's F-1/F-2 sat unresolved for several phases.
2. **Proceed to Phase 14 (UI/UX redesign)** if the project owner has an actual design
   brief ready — but get that brief first; do not let an engineer (human or AI) invent
   the scope.

Either way, **Phase 15 (deployment) should not start** until the cookie-domain decision
(§8) is made and a real payment-provider go-live decision exists — both are named,
unresolved prerequisites, not optional polish.

## 20. Instructions and constraints for future engineering sessions (ChatGPT or Claude Code)

- **Read the relevant phase's audit doc in `docs/` before changing code in that area.**
  They contain the actual reasoning, not just a changelog.
- **Never fabricate**: businesses, prices, licences, bookings, quotations, reviews,
  contact details, or payment confirmations. This is the project's single most
  consistently enforced rule across 13 phases.
- **Never mark a membership/payment "active"/"completed" except through a provider's
  own confirmed signal** (signature-checked webhook or explicit verify call). Never add
  a code path that lets a client request alone activate or upgrade a membership.
- **Never treat the mock payment/email providers as production-ready.** They exist
  solely so tests and local dev don't need real credentials.
- **Keep frontend and backend as separate workspaces** — no cross-importing; duplicate
  small enums instead, following the existing precedent.
- **Keep phase commits separate** — one phase, one commit (or a small series), never
  bundled with an unrelated phase's changes.
- **Before committing**: run `git status`/`git fetch` and compare local vs. remote HEAD;
  stage only the files that belong to the current phase; scan the diff for anything that
  looks like a real secret; never force-push, amend a pushed commit, or discard
  uncommitted work without checking first.
- **This document's own accuracy decays.** Before relying on any specific claim here for
  an implementation decision, re-verify it against the actual current source — this
  handoff was originally written at commit `87673d1` and has been updated in place
  (not rewritten) as of commit `88d6fa9` (§16) to track three housekeeping/hardening
  passes; it is still a snapshot, not a live-updating reference, so re-verify before
  trusting any specific claim.
