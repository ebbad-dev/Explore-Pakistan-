# Phase 8 Audit — Booking Inquiry and Management System

Written before any Phase 8 code, per the brief's explicit Phase Zero requirement. Documents
what actually exists today, not what the brief assumes exists.

## 1. Existing `Package` structure (`server/src/modules/packages/package.model.js`)

Confirmed fields (do not assume — these are the real ones):

| Field | Type | Notes |
|---|---|---|
| `slug` | String, unique | The identifier used everywhere else (`destinationSlugs`, frontend's `pkg.id`). |
| `title` | String | |
| `destinationSlugs` | [String], non-empty | |
| `operator.name` / `operator.sourceUrl` | String / String (`https://` only) | |
| `priceVerifiedAt` | Date, required | |
| `priceValidUntil` | Date, nullable | Not populated by the original migrated data. |
| `priceAmount` | Number, required, ≥0 | |
| `currency` | String, default `'PKR'` | |
| `priceBasis` | enum `['per-person','per-couple','per-vehicle','per-group','not-stated']` | |
| `priceQualifier` | enum `['starting-from','fixed-published-rate']` | |
| `durationLabel` | String | Free text, e.g. "5 days / 4 nights". |
| `duration.minDays` / `duration.maxDays` | Number | |
| `departureContext` | String | |
| `inclusions` / `exclusions` / `caveats` | [String] | |
| `membershipEligibility` | enum array `['explorer','plus','trailblazer']` | |
| `availabilityStatus` | enum `['not-verified','verified','unavailable']` | |
| `bookingMode` | enum `['inquiry-only']`, locked | Already always `'inquiry-only'` — no instant-book code path exists anywhere to re-use or defend against; this phase must not create one. |
| `isPublished` | Boolean | |

There is no `tags`, `shortDescription`, or booking-adjacent field beyond the above.

## 2. Existing package user journey

There is **no dedicated package-detail route**. A package is shown as a `PackageCard`
(`src/main.jsx`, in `PackagesPage`) with a "Price details" button that opens a side
`Modal` containing `PackageDetails` — operator, price, duration, departure context,
inclusions/exclusions, caveats, a membership-savings callout, and two actions: "View
operator details" (external link to `pkg.sourceUrl`) and "Plan a similar trip" (links
to `/plan`). **This is the existing "package detail interface"** the brief refers to —
the inquiry form is added inside this `PackageDetails` modal, not a new route, so the
existing layout and the "Price details" entry point are preserved exactly.

The frontend never reads the server's raw field names directly — `src/services/api/
normalize.js`'s `normalizePackage()` maps every package document to the long-standing
local shape (`id` = slug, `pricePkr` = `priceAmount`, `operatorName`, `sourceUrl`,
`sourceCheckedAt`, `durationDays`, etc.) that `PriceTag`/`PackageCard`/`PackageDetails`
already render. The new inquiry form must work from this same normalized shape on the
frontend, but the backend's `POST /booking-requests` must resolve the **real** package
document from MongoDB by slug — never trust any package field the frontend sends.

## 3. Existing booking-related functionality

None, functionally. Two unused pieces of forward-looking scaffolding exist from Phase 1
and were never wired to anything:

- `server/src/services/email/templates.js`'s `bookingConfirmationEmail()` and
  `bookingStatusEmail()` — already written, already exported from `emailService` as
  `sendBookingConfirmationEmail`/`sendBookingStatusEmail`, but called from nowhere in
  the codebase (confirmed by search). Their wording already matches this phase's
  required tone ("This is not a confirmed reservation", status-update phrasing) closely
  enough to reuse directly rather than write new templates — this phase wires them up
  instead of duplicating them.
- `bookingMode: 'inquiry-only'` on `Package` (confirmed Phase 2/7 — see above).

No `Booking`/`BookingRequest`/`Reservation`/`Notification` model, controller, route, or
frontend component exists anywhere in the repository.

## 4. Required data models

- **`BookingRequest`** (new) — see §5 for the full field list derived from the brief,
  matched against the real `Package` fields in §1 (not the brief's assumed field names).
- **`Notification`** (new) — generic, reusable: `userId`, `type`, `title`, `message`,
  `resourceType`, `resourceId`, `readAt`, timestamps.

No change to `Destination`, `Package`, `Trip`, or `Favorite` schemas is required —
`BookingRequest` references a package by slug and snapshots everything it needs,
exactly as the brief specifies, rather than needing a new field on `Package` itself.

## 5. Booking lifecycle

Statuses, matching the brief's recommendation (confirmed as sensible against the real
`Package.availabilityStatus` enum style already in the codebase — plain lowercase,
hyphen-free, string enum): `pending`, `under_review`, `operator_contacted`,
`awaiting_customer`, `confirmed`, `declined`, `cancelled`. Transition matrix implemented
server-side only (§8 of the brief) — the frontend never supplies a raw status to any
customer-facing endpoint, and the admin status-update endpoint validates every
transition against an explicit allowlist, not just role.

## 6. API contracts

See `docs/API_DOCUMENTATION.md`'s new "Booking requests" and "Notifications" sections
(added once the implementation exists — not written ahead of the code, so it can't drift
from what's actually built). Route shapes mirror the existing `Trip`/`Favorite` and
admin-destination/package patterns exactly:

- Customer: `POST /booking-requests`, `GET /booking-requests/my`, `GET
  /booking-requests/:id`, `POST /booking-requests/:id/cancel` — every lookup scoped to
  `{_id, userId: req.user._id}`, uniform `404` for "doesn't exist" vs. "not yours" (the
  exact pattern `trip.controller.js` already established).
- Admin: `GET /admin/booking-requests`, `GET /admin/booking-requests/:id`, `PATCH
  /admin/booking-requests/:id/status`, `POST /admin/booking-requests/:id/notes` — same
  `authenticate`+`authorize('admin')`+CSRF stack as every other `/admin/*` route.
- Notifications: `GET /notifications`, `PATCH /notifications/:id/read`, `POST
  /notifications/read-all` — same per-user-scoped pattern.

## 7. Notification architecture

A plain Mongoose collection, created and read synchronously from the booking-request
controller at each lifecycle transition (not a queue/worker — nothing in this codebase
uses one, and the brief doesn't ask for one). Reuses the exact admin `recordAuditLog`
pattern's philosophy: write-and-move-on, never let a notification-write failure roll
back the real state change it's recording.

## 8. Admin integration

`src/admin/` already has the full layout/nav/table/form-component toolkit built in
Phase 7 (`AdminLayout`, `DataTable`, `Pagination`, `StatusBadge`, `ConfirmDialog`,
`AdminState`, form-field helpers) and the admin API client pattern
(`src/services/api/admin.js`). The new `BookingRequestsPage`/`BookingRequestDetailPage`
reuse all of it rather than inventing a second set of primitives. `GET /admin/dashboard`
already returns `{ users, destinations, packages, stories, recentActivity }` — this
phase extends it with a `bookingRequests` key, preserving every existing key unchanged.

## 9. Security requirements

Everything Phase 5–7 already established applies unchanged: `authenticate`/
`authorize('admin')` on every protected route, `.strict()` Zod schemas + explicit
field allowlists (never `$set: req.body`), CSRF on every mutation, uniform 404 for
cross-user resource access, no sensitive field ever returned by any endpoint. New to
this phase: an idempotency mechanism (a per-user unique key, mirroring the
`{userId, sourceLocalId}` partial-unique-index pattern `Trip` already uses for guest
import) and a customer/admin content split (status history is customer-visible,
administrative notes are not) enforced by **never selecting the notes field into any
customer-facing response**, not by filtering it out after the fact.

## 10. Migration considerations

None — this is a wholly new collection; nothing existing needs migrating. The only
cross-cutting concern is §19 of the brief: a `Package` (or `Destination`) that has any
`BookingRequest` referencing it must not be hard-deletable in a way that orphans that
request's history. `BookingRequest.packageSnapshot` already makes the request
self-contained (its historical data survives even if the live package is edited,
unpublished, or later deleted), but the existing `deletePackage`/`deleteDestination`
reference-count guards (Phase 7) are extended to also check for referencing
`BookingRequest` documents, so a hard delete is refused the same way it already is for
a referencing `Trip`.

## What Phase 8 will not touch

- No payment processing, no card data, no instant reservation — `bookingMode` stays
  locked to `'inquiry-only'` and no endpoint anywhere accepts a value for it.
- No guest booking — every booking endpoint requires an authenticated session, per the
  brief's explicit scope limitation.
- Trip planner, favourites, membership simulation, stories, destination/package public
  browsing — untouched.
