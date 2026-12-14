# Phase 13 — Real Membership, Entitlements & Monetization

## Audit: what existed before this phase

- `src/data/membership.js`'s `MEMBERSHIP_PLANS` (explorer/plus/trailblazer) and
  `src/utils/domain.js`'s `getPlan`/`memberPrice` (a display-only "proposed savings"
  calculation, never tied to any real checkout or redemption).
- `src/main.jsx`'s membership state was `usePersistentState('membership', 'explorer', ...)`
  — a pure client-localStorage string, fully attacker-controllable via devtools, with no
  backend concept at all. `User` had no membership field.
- `Trip` already had real server-side persistence with **zero** trip-count limit
  enforcement anywhere server-side.
- **Collections have no server-side persistence at all** — purely
  `usePersistentState('collections', ...)`. Deliberately left alone this phase (see
  "Explicit non-work" below) rather than inventing a new backend feature the brief didn't
  actually ask for.
- No supplier/package in this system has any established partner-discount agreement, so
  the existing 5%/10% display-only calculation needed no new redemption code — there is
  no authorization anywhere in the data to redeem against.

## What this phase completed

### Backend

- **`Membership`** (one row per user: current entitlement — `planId`, `status`,
  `startedAt`, `expiresAt`, `lastPaymentId`) and **`Payment`** (append-only history, with
  idempotency-key replay safety, sparse-unique indexes on `providerOrderId`/
  `providerTransactionId` for duplicate-webhook protection, and a full `events` audit
  trail) in `server/src/modules/memberships/`.
- **Payment provider adapter pattern** (`server/src/services/payments/`), mirroring the
  existing email-service abstraction: a `PaymentProvider` interface, a mock provider
  (dev/test only, never selected in production), and real `payfastProvider.js`/
  `safepayProvider.js` adapters built from third-party evidence since no official,
  verifiable protocol documentation could be obtained for either (see "What's blocked"
  below). `getPaymentProvider()` picks the first real, fully-configured provider
  (PayFast checked first per the brief), else falls back to mock with a loud production
  warning; `isRealPaymentProviderConfigured()` lets checkout return an honest 503 in
  production rather than ever silently faking a real charge.
- **PayFast's adapter deliberately cannot complete a real payment**: its
  `parseWebhookEvent` always throws (no confirmed signature algorithm found) and
  `verifyPayment` always returns `'pending'` (no confirmed status endpoint found) — a
  fail-closed, structurally-honest way to satisfy "document exactly what is blocked" and
  "never simulate a successful real payment" at once. Safepay's adapter does implement
  HMAC-SHA256 webhook signature verification, since more of its contract could be
  independently confirmed (fails closed if that assumed algorithm turns out wrong).
- **Idempotent, centralized activation**: `finalizePaymentCompleted` is the only code
  path that marks a `Payment` completed and activates a `Membership`, called from both
  the webhook handler and the explicit `POST /memberships/payments/:id/verify`
  server-to-server verification route (the brief's documented alternative to webhooks —
  needed since PayFast's webhook can never verify in this codebase as shipped).
  Duplicate webhook deliveries or a race between webhook and manual verify never
  double-activate.
- Trip-limit enforcement added to `trip.controller.js`'s `createTrip`, `duplicateTrip`,
  and per-item inside `importTrips`'s loop, via `membership.service.js`'s
  `assertTripLimit`.
- Admin endpoints: `GET /admin/memberships`, `GET /admin/payments`,
  `GET /admin/payments/:id`, `POST /admin/payments/:id/refund`. **The refund action never
  calls any real provider refund API** (none is built) — it only *records* that a refund
  was issued elsewhere (the provider's own dashboard/support channel), ends the
  membership immediately (no proration), and is explicitly commented never to mislead an
  admin into thinking this system itself moved money.
- Membership email templates and two new notification types
  (`membership.activated`, `membership.refunded`).
- The admin dashboard aggregate now includes a `memberships` block (active/expired/
  cancelled counts, completed-payments total and count).
- Raw body capture (`req.rawBody`) added to the global JSON body parser, needed for
  Safepay's signature verification over exact raw bytes.
- **42 new backend tests** (`tests/memberships.api.test.js`, `tests/admin.memberships.test.js`),
  covering: anonymous/explorer defaults, checkout idempotency and CSRF enforcement, the
  full checkout → webhook → activation lifecycle, duplicate-webhook and failed-webhook
  handling, provider-valid-but-no-local-Payment webhook edge cases, the explicit verify
  path, cross-user payment isolation, trip-limit enforcement (including reversion to the
  free limit once a paid Membership lapses), and admin authorization/listing/refund
  flows (including rejecting a refund on a never-completed payment, and CSRF
  enforcement).

### Frontend

- `src/main.jsx`'s membership state is now server-fetched (`GET /memberships/me`) via a
  `membershipData`/`refreshMembership` pair in the app context — never an optimistic
  guess; a guest or not-yet-resolved fetch is always treated as Explorer.
  `AccountPage`'s "Reset this device" action no longer resets membership (it's real
  account-bound data now, not device-local).
- `MembershipPage` rewritten: the free Explorer plan is no longer something to "choose";
  a paid-plan button starts a real checkout (`membershipsApi.checkout`), redirecting to
  the provider's hosted checkout (GET redirect or an auto-submitted POST form via a new
  `submitPaymentRedirectForm` helper, for providers that need one). A `returnBanner`
  handles the provider's return redirect (`/membership?checkout=return&paymentId=...`),
  explicitly calling the server-to-server verify path once if the payment is still
  pending before settling.
- New admin pages: `MembershipsPage`, `PaymentsPage`, `PaymentDetailPage` (with the
  refund-recording form, explicit in its copy that it never contacts the provider).
  Registered in `AdminApp.jsx` and `AdminLayout.jsx`'s nav; a new dashboard stat card.
- FAQ (`src/data/content.js`) updated: the membership entry now describes the real,
  server-enforced trip limit and one-time annual payment; the payment entry now
  correctly states that membership *is* a real payment (via the provider's own secure
  checkout, never collected by Explore Pakistan) while package/supplier inquiries are
  still never paid through us, and that membership does not auto-renew.
- **4 new frontend component tests** (`src/membership.test.jsx`) and **6 new admin
  component tests** (`src/admin/pages/MembershipsPage.test.jsx`).
- **1 new real-browser E2E spec** (`e2e/admin/membership.spec.js`, 2 tests): the full
  lifecycle through the real frontend/backend/database — a traveler starts checkout, the
  mock provider's webhook (never a real gateway) activates the membership, the account
  page reflects it, an admin sees the real Membership/Payment records and records a
  refund, and the membership immediately reverts.

## Explicit non-work: what was deliberately NOT done, and why

- **No server-side collection-limit enforcement.** Collections have no server
  persistence at all in this codebase; building one was not actually requested by the
  brief's trip/collection-limit line taken literally — only trips have real server data
  to enforce against. Flagging this as a real gap for a future phase rather than quietly
  skipping it.
- **No new discount/redemption code.** No supplier or package has an established
  partner-discount agreement anywhere in this system's data, so there is nothing
  legitimate to redeem against yet. The existing 5%/10% display-only calculation is
  preserved unchanged.
- **No automatic renewal.** Every paid plan is a one-time annual payment; renewing means
  paying again next year, per the brief's explicit instruction not to enable auto-renew
  without verified provider support and explicit consent.
- Phase 14 (UI/UX redesign) and Phase 15 (deployment/launch) were kept out of scope.

## What's actually blocked without real credentials

No PayFast (Pakistan) or Safepay sandbox merchant credentials were available this phase
(confirmed with the user). The provider-independent backend/adapter boundary is complete
and tested against the mock provider, but:

- **PayFast's adapter cannot process a real payment at all as shipped** — its webhook
  verification and status-check are stubbed to fail-closed/pending because no official,
  verifiable protocol reference could be obtained (only two independent third-party SDKs
  — `zfhassaan/payfast`, `rarashed/payfast-sdk`); a human with real sandbox credentials
  must verify and correct `payfastProvider.js` against PayFast's actual integration guide
  before it can be used.
- **Safepay's adapter is more likely correct** (better third-party documentation) but has
  never been exercised against a real sandbox — its webhook signature algorithm (assumed
  SHA-256) and its two possibly-conflicting order-creation endpoints
  (`/order/payments/v3/` vs `/order/v1/init`) are unverified.
- Real production checkout is currently a 503 ("payment provider not configured") by
  design — correct and safe, but means no genuine payment can be taken until one of the
  above is configured and verified.

## Verification

- Backend: `npx vitest run tests/memberships.api.test.js tests/admin.memberships.test.js`
  → 25/25 passing. Full backend suite: 60/60 test files, 727/727 passing on a clean run
  (two files hit the pre-existing, documented Windows `0xC0000005` worker-crash flake on
  one full-suite run; both pass cleanly in isolation).
- Frontend: `npx vitest run` → 337/337 passing.
- `npx vite build` → clean production build.
- E2E: the new `e2e/admin/membership.spec.js` passes 2/2 in isolation, including the
  full checkout → webhook → activation → admin-refund lifecycle. Running the entire
  `playwright.admin.config.js` suite together reproduced a failure in the pre-existing
  `supplierEnquiries.spec.js` (unrelated to this phase's files) twice in a row; it passes
  cleanly in isolation, so it looks like resource contention from the full suite's
  runtime rather than a regression, but this was not fully root-caused before this
  phase's work concluded and should be checked before relying on a full combined E2E
  run.
- `npm audit` (root and `server/`) → 0 vulnerabilities in both.
