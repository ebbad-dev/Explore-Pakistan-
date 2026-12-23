# Booking requests (Phase 8)

A genuine booking-**inquiry** workflow — never a reservation or payment system. See
`docs/PHASE_8_AUDIT.md`'s "core business definition" for why: Explore Pakistan lists
third-party operators and their packages, but has no live supplier inventory, no
operator reservation API, and no payment gateway. A customer's submission is a request
Explore Pakistan reviews and, if the operator genuinely confirms, follows up on — it
never implies an instant reservation.

## Lifecycle

```
pending ──> under_review ──> operator_contacted ──> awaiting_customer
   │             │                   │                     │
   ├─────────────┼───────────────────┼─────────────────────┤
   ▼             ▼                   ▼                     ▼
declined     declined           confirmed              declined
   │             │                   │
cancelled    cancelled           cancelled (admin-only, requires
                                  operatorCancellationConfirmed)
```

The exact transition matrix (`BOOKING_STATUS_TRANSITIONS`,
`server/src/modules/booking-requests/bookingRequest.model.js`) is enforced
**server-side only** — neither the customer nor the admin frontend can assign an
arbitrary status; every `PATCH /admin/booking-requests/:id/status` call is checked
against it and rejected with `409` if the transition isn't listed.

- A request only reaches `confirmed` when an administrator submits genuine operator
  confirmation details (`method`/`reference`/`confirmedAt`/`internalExplanation`) in
  the same request — never implied by merely viewing the request, marking it "under
  review", or contacting the operator.
- `confirmed → cancelled` is the one transition requiring an additional explicit
  acknowledgement (`operatorCancellationConfirmed: true`) beyond the matrix check — the
  brief singles this case out as needing "an authorized administrative cancellation
  workflow", not an ordinary status change.
- A customer may self-cancel only from `pending`/`under_review`/`operator_contacted`/
  `awaiting_customer` (`CUSTOMER_CANCELLABLE_STATUSES`) — never from `confirmed`, which
  must go through the admin workflow above.
- `declined` and `cancelled` are terminal.

## The package snapshot

When a customer submits an inquiry, the server resolves the **real** `Package`
document by slug and builds a `packageSnapshot` from it — operator name/URL,
destinations, duration, price amount/currency/basis/qualifier, and the price's
verification date. Nothing about price, operator, or publication status is ever
accepted from the client. The snapshot is then permanently fixed: it does not change
if the live package is later edited, unpublished, or deleted, so a request's historical
display always reflects what the customer actually saw and inquired about. Every
customer-facing surface shows the explicit disclaimer: "The listed package price is
indicative and subject to confirmation by the tour operator."

An inquiry can only be created against a package that is `isPublished: true` and whose
`availabilityStatus` isn't `'unavailable'`. `bookingMode` stays permanently
`'inquiry-only'` — it isn't in any admin field allowlist or Zod schema anywhere, so
there is no path, now or by a future accidental form change, to set it to anything
implying instant booking.

## Idempotency

`POST /booking-requests` accepts an optional `Idempotency-Key` header (validated
against `/^[a-zA-Z0-9_-]{1,100}$/`). Replaying the same key for the same user returns
the original request's exact response instead of creating a second one — the
uniqueness is enforced by a real database-level partial unique index on
`{userId, idempotencyKey}` (only applies when the key is a string, mirroring `Trip`'s
`sourceLocalId` pattern), not just an application-level check. A request with no key
behaves exactly as before — idempotency is opt-in, matching how the frontend's
`BookingInquiryForm` generates one fresh key per form instance and reuses it only on a
genuine retry of the same submission.

## Customer vs. administrator visibility

`statusHistory` (who/when/what changed, with a customer-visible `message`) and
`adminNotes` (free-text internal notes, `adminUserId`/`note`/`createdAt`) are two
structurally separate arrays on the same document. Every customer-facing controller
function either `.select('-adminNotes')`s the query or runs the result through a
shared `toCustomerView()` helper that deletes the field — `adminNotes` is never
selected into, or present in, any response a customer can receive. The admin detail
endpoint (`GET /admin/booking-requests/:id`) is the only place it's ever returned.

## Notifications and email

Every real lifecycle event (received, each admin-driven status change, customer
cancellation) creates a `Notification` document for the customer and sends a
transactional email via the existing provider abstraction
(`emailService.sendBookingConfirmationEmail`/`sendBookingStatusEmail` — two templates
written in Phase 1 but never wired to anything until this phase). Both are
write-and-move-on: a notification or email failure is caught, logged, and never rolls
back or fails the booking request/status change that triggered it. See
`docs/NOTIFICATIONS.md` for the notification model itself.

## Admin reference-count protection

Deleting a `Package` is refused (`409`) if any `Trip` still references its slug *or*
any `BookingRequest` still references its `_id` — "unpublish instead of delete" applies
to both. The `BookingRequest`'s own `packageSnapshot` stays independently readable
regardless (it doesn't depend on the live `Package` document existing), but the live
reference itself is still guarded, per the brief's explicit instruction.

## Documents and reports (D2)

Travellers find printable summaries of their own inquiries and supplier enquiries
at `/account/documents`. Administrators can export a CSV report without personal
details from `/admin/reports`. See `docs/API_DOCUMENTATION.md` for the rules.
Generated PDF download is not implemented (pending D1b).

Tests: `server/tests/admin.enquiryReport.test.js`,
`src/documentCentre.test.jsx`, `src/admin/pages/ReportsExportPage.test.jsx`.

## Testing

- **Model**: `server/tests/bookingRequest.model.test.js` — defaults, required fields,
  date-order validation, the partial unique index's per-user/key-presence behavior, the
  transition matrix's shape, `generateRequestNumber()`'s format.
- **Customer API**: `server/tests/bookingRequests.api.test.js` — creation (snapshot
  correctness, session-derived identity, field-injection rejection, unpublished/
  unavailable-package rejection, date/traveler/phone validation, CSRF), idempotency
  (replay, a different key, a malformed key), listing/retrieval (cross-user 404
  isolation, `adminNotes` absence), cancellation (eligible/terminal/cross-user/CSRF).
- **Admin API**: `server/tests/admin.bookingRequests.test.js` — authorization,
  search/filter, the full detail view (including `adminNotes`), valid/invalid
  transitions, the mandatory-confirmation and mandatory-acknowledgement requirements,
  notes.
- **Emails**: `server/tests/bookingEmails.test.js` — an email is actually sent at each
  lifecycle event with the correct, honest wording, and a forced provider failure never
  prevents the real request/status change from saving.
- **Dashboard**: `server/tests/admin.dashboard.test.js` — real per-status counts, not
  hardcoded numbers.
- **Package deletion guard**: `server/tests/admin.packages.test.js` — refused while a
  `BookingRequest` references the package.
- **Frontend**: `src/services/api/bookingRequests.test.js` (service layer),
  `src/bookingInquiry.test.jsx` (the inquiry form: sign-in redirect, successful
  submission, contact-method validation), `src/myInquiries.test.jsx` ("My Travel
  Inquiries": listing, detail view, cancellation).
- **Real database**: see `docs/IMPLEMENTATION_PROGRESS.md`'s Phase 8 milestone J for
  the live-server, real-MongoDB verification run (full lifecycle including a process
  restart, cross-user isolation, and cleanup) — not something the automated suite alone
  can prove.

## Known limitations

- No guest booking — every booking endpoint requires an authenticated session, per the
  brief's explicit scope.
- No destructive deletion of a `BookingRequest` — only status transitions and
  cancellation.
- `confirmed → cancelled`'s "authorized administrative cancellation workflow" is
  enforced as an explicit acknowledgement flag plus the existing admin role/CSRF/audit
  stack, not a separate dedicated endpoint or secondary approval step.
