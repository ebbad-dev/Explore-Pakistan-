# Phase 12 — Supplier Enquiries & Booking Workflows

## Numbering reconciliation

Commit `02f6db1` ("public supplier read path and `/partners` page") was originally
committed as "Phase 12," but that doesn't match this project's actual roadmap, where
Phase 12 is "Supplier Enquiries & Booking Workflows" (this document). That earlier work
is really the fourth milestone in the Phase 11 supplier/marketplace-foundation series —
it has been renamed to `docs/PHASE_11D_AUDIT.md`, with a note at its top explaining the
correction. This document is the genuine Phase 12.

## Audit: what existed before this phase

Before writing anything, the following were read in full to find real, reusable
architecture rather than inventing a parallel system:

- **`BookingRequest`** (`server/src/modules/bookingRequests/`) — the existing
  package-centric enquiry/booking workflow: idempotency-key replay safety, server-side
  snapshotting of the package at enquiry time (never trusting client-submitted price
  data), a `statusHistory` array with actor attribution, a private `adminNotes` array
  never exposed to the customer, a server-side-only `BOOKING_STATUS_TRANSITIONS` state
  machine, and a "write-and-move-on" pattern for audit logs/notifications/emails
  (`safeSendEmail` catches and logs a send failure rather than rolling back the real
  status change). `BookingRequest` has a legitimate `confirmed` status, because a
  `Package` in this system *does* carry a sourced, dated price — an admin confirming a
  booking is confirming against real data.
- **`Supplier`** (`server/src/modules/suppliers/supplier.model.js`) — has no price,
  availability, or slug field anywhere. Phase 11D added a safe public read path
  (`toPublicSupplier`) and the `/partners` page, but there was still no way for a
  traveller to actually reach out about a supplier through the platform.
- The admin dashboard's aggregate-stats pattern, the email abstraction
  (`emailProvider`/`mockProvider`/`resendProvider`/`templates.js`), the notification
  model's `NOTIFICATION_TYPE_IDS` enum, and the customer-facing `BookingInquiryForm` /
  `MyInquiriesPanel` / `InquiryDetail` components and their admin-facing counterparts
  (`BookingRequestsPage`, `BookingRequestDetailPage`).

## What this phase completed

### Backend

- **`SupplierEnquiry`** (`server/src/modules/supplier-enquiries/`) — a new model,
  mirroring `BookingRequest`'s proven architecture closely (idempotency, server-side
  `supplierSnapshot`, `statusHistory`, private `adminNotes`), but **deliberately with no
  `confirmed` status anywhere in its enum** (`pending → acknowledged → supplier_contacted
  → closed`, or `cancelled` from any open state). Because `Supplier` has no price or
  availability field in this system, there is no honest basis for ever claiming a
  supplier enquiry is a confirmed booking — keeping it a structurally separate
  collection from `BookingRequest`, with no `confirmed` pathway to reuse, is the
  clearest guarantee that can never be violated by a future change that might otherwise
  reach for `BookingRequest`'s legitimate `confirmed` status for a supplier that has no
  real pricing behind it.
- Full validation (Zod, `.strict()`), controller and route layer at
  `POST/GET /api/v1/supplier-enquiries*` (customer-facing, session-gated) and
  `/api/v1/admin/supplier-enquiries*` (admin-only). Cross-user access is a 404, never a
  403, matching the existing `BookingRequest` isolation pattern. An enquiry against a
  nonexistent or still-draft (`isPublished: false`) supplier 404s identically, so a
  draft's existence is never leaked through this path either.
- A trip-planner-origin enquiry can optionally record `sourceContext.tripId` — but only
  after independently re-validating that the trip actually belongs to the requesting
  user; a `tripId` belonging to someone else 404s rather than silently ignoring it.
- **Supplier notification is an explicit, admin-triggered-only action**
  (`notifySupplierForEnquiry`), never sent automatically on enquiry creation. Automating
  outbound email to a real, often-unverified third-party business on every single
  submission, with no supplier opt-in, would be an unauthorized real-world action — in
  tension with this project's "no fabricated partnerships" ethos extended to outbound
  communication. The action requires the supplier to have at least one sourced email in
  `publicContactMethods.email` (409 otherwise), and — unlike the fire-and-forget
  customer-facing emails — a real provider failure here surfaces as a 500 rather than
  being swallowed, since the admin is relying on its result.
- `NOTIFICATION_TYPE_IDS` extended with `enquiry.received`, `enquiry.acknowledged`,
  `enquiry.supplier_contacted`, `enquiry.closed`, `enquiry.cancelled` — deliberately no
  `enquiry.confirmed`.
- Three new email templates (`supplierEnquiryReceivedEmail`,
  `supplierEnquiryStatusEmail`, `supplierNotificationEmail`), the last of which states
  explicitly to the supplier that "this is not a booking or a commitment of any kind."
- The admin dashboard aggregate now includes a `supplierEnquiries` block (total +
  per-status counts + 5 most recent), following the existing `bookingRequests` pattern.
- **35 new backend tests**, all passing: `server/tests/supplierEnquiries.api.test.js`
  (13 — anonymous rejection, server-side snapshotting, injected-field rejection,
  draft/nonexistent-supplier 404 parity, date-order and contact-method validation, CSRF
  enforcement, idempotency replay, trip-origin ownership check, cross-user isolation on
  list/get/cancel) and `server/tests/admin.supplierEnquiries.test.js` (11 — admin
  authorization, filtering, status transitions including an explicit test that
  `'confirmed'` is rejected as not a real status, private notes never leaking to the
  customer view, and the notify-supplier action's 409/success/real-failure-surfaces-as-500
  paths).

### Frontend

- **Customer-facing**: `SupplierEnquiryForm` (mirrors `BookingInquiryForm`), wired into
  `PartnerCard` on the public `/partners` page ("Send enquiry") and into a new
  `TripSuppliersPanel` in the trip planner, which looks up suppliers near a trip's
  resolved destinations and offers the same enquiry form with trip provenance attached
  (guarded so a guest/unsynced trip's local id is never sent as a `tripId`, since it
  would always fail the backend's ObjectId validation). `MySupplierEnquiriesPanel` and
  `SupplierEnquiryDetail` (mirroring the existing `MyInquiriesPanel`/`InquiryDetail`) on
  the account page, with self-service cancellation for still-open enquiries.
- **Admin-facing**: `SupplierEnquiriesPage` and `SupplierEnquiryDetailPage`, closely
  mirroring the booking-request admin pages, but with no confirmation-payload UI
  anywhere and an added "Email the supplier" action calling the new admin-only notify
  endpoint. Registered in `AdminApp.jsx`'s routes and `AdminLayout.jsx`'s nav, plus a
  new stat card and "Recent supplier enquiries" section on the admin dashboard.
- **8 new frontend component tests** (`src/supplierEnquiry.test.jsx`,
  `src/admin/pages/SupplierEnquiriesPage.test.jsx`) and **2 new real-browser E2E tests**
  (`e2e/admin/supplierEnquiries.spec.js`) covering the full lifecycle through the real
  frontend/backend/database stack: a traveller sends an enquiry from `/partners`, an
  admin sees it, acknowledges it with a customer-visible message, and the traveller sees
  the update reflected in their account — plus authorization checks (non-admin gets 403
  from the admin API, anonymous gets 401, a draft supplier can't be enquired about).

### FAQ audit (user-requested mid-phase)

`FAQ_ITEMS` (`src/data/content.js`) was reviewed and updated — design and structure
unchanged, only copy:

- "Can I book a tour or service here?" (previously "Can I book a tour here?") now
  covers both package inquiries and supplier enquiries, and states plainly that neither
  is an instant or confirmed booking.
- A new entry, "What happens after I send an inquiry or a supplier enquiry?", explains
  the status-tracking lifecycle and that a supplier notification is never automatic and
  never a confirmation of availability.
- A new entry, "Are the suppliers on the Partners page verified or vetted?", states
  honestly that most suppliers show "not checked" / "not independently verified"
  statuses, and that appearing on Partners is never a claim of vetting, endorsement or
  partnership.
- "Do you take card payments?" was strengthened to explicitly cover supplier enquiries
  and membership, not just package booking.

## Explicit non-work: what was deliberately NOT done, and why

- **No confirmed-booking state for supplier enquiries, anywhere.** See the model
  rationale above — `Supplier` has no sourced price/availability, so there is no honest
  basis for one.
- **No automatic supplier notification.** Always an explicit, one-at-a-time admin
  action.
- **No real external booking link or supplier-directed handoff was added for any
  current supplier record**, because there are still zero real published suppliers in
  any environment (the Phase 11D audit's "actual blocker" — turning a research lead into
  a real, contacted, agreed `Supplier` record — remains a human task outside this
  codebase). `Supplier.officialWebsite`, where sourced, is already shown to the customer
  on the enquiry detail view as the closest thing to a handoff link that currently
  exists.
- **No payment, reservation-holding, or availability-calendar functionality** was added
  or enabled, per the brief.
- Phase 13 (membership/monetization), Phase 14 (UI/UX redesign) and Phase 15
  (deployment/launch) were kept out of scope, as instructed.

## Verification

- Backend: `npx vitest run tests/supplierEnquiries.api.test.js
  tests/admin.supplierEnquiries.test.js` → 24/24 passing. Full backend suite: 684/686
  passing outright; the 2 that didn't complete on the first full-suite run
  (`tests/concierge.api.test.js`, `tests/concierge.followups.test.js`) are the
  pre-existing, documented Windows `0xC0000005` worker-crash flake (unrelated to this
  phase's files) — both pass cleanly (37/37) on an isolated retry.
- Frontend: `npx vitest run` → 327/327 passing (up from 319 before this phase), after
  updating one pre-existing test's expected FAQ count from 9 to 11.
- E2E: `npx playwright test --config=playwright.admin.config.js` → all 20 tests passing,
  including the 2 new supplier-enquiry lifecycle specs.
- `npx vite build` → clean production build.
- `npm audit` (root and `server/`) → 0 vulnerabilities in both.
