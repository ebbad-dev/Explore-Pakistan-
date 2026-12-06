# Admin dashboard and content management (Phase 7, extended in Phase 8 and Phase 9)

A dedicated administrative area at `/admin`, separate from the public site, that lets
administrators manage destinations, tour packages, stories, users, booking inquiries,
review moderation, and view a log of administrative activity — without touching source code or the
database directly.

## Who can access it

Only an account with `role === 'admin'` (`server/src/modules/users/user.model.js`).
There is no self-service way to become an administrator:

- No public registration endpoint grants the `admin` role.
- No admin-facing form lets one administrator promote another account to `admin`.
- The only way to create an administrator is `server/src/scripts/createAdmin.js`, run
  directly against the database — unchanged since Phase 5.

The frontend's `RequireAdmin` guard (`src/admin/AdminApp.jsx`) hides the admin UI from a
signed-out or non-admin visitor, but this is a user-experience convenience only. Every
`/api/v1/admin/*` endpoint independently enforces `authenticate` + `authorize('admin')`
server-side — an unauthenticated request gets `401`, a signed-in traveler gets `403`,
regardless of what the frontend did or didn't render.

## What it manages

| Area | Backend module | Frontend pages |
|---|---|---|
| Dashboard | `server/src/modules/admin/admin.controller.js` | `src/admin/pages/DashboardPage.jsx` |
| Destinations | `server/src/modules/destinations/` | `DestinationsPage.jsx`, `DestinationFormPage.jsx` |
| Tour packages | `server/src/modules/packages/` | `PackagesPage.jsx`, `PackageFormPage.jsx` |
| Stories | `server/src/modules/stories/` | `StoriesPage.jsx`, `StoryFormPage.jsx` |
| Users | `server/src/modules/users/` (admin endpoints) | `UsersPage.jsx`, `UserDetailPage.jsx` |
| Images | `server/src/services/images/`, `server/src/modules/admin/image.controller.js` | upload control embedded in `DestinationFormPage.jsx` |
| Audit log | `server/src/modules/admin/auditLog.model.js`/`.service.js` | `AuditLogsPage.jsx` |
| Booking inquiries (Phase 8) | `server/src/modules/booking-requests/` | `BookingRequestsPage.jsx`, `BookingRequestDetailPage.jsx` |
| Reviews (Phase 9) | `server/src/modules/reviews/` | `ReviewsPage.jsx`, `ReviewDetailPage.jsx` |

Full endpoint-by-endpoint detail is in `docs/API_DOCUMENTATION.md`'s "Admin" section;
schema detail is in `docs/DATABASE_SCHEMA.md`.

## Dashboard statistics

Every number on `GET /admin/dashboard` is a real MongoDB count or aggregate query run
at request time — nothing is hardcoded, and nothing is derived from any frontend
`localStorage` state. As of Phase 8, this includes real per-status booking-inquiry
counts and the 5 most recent inquiries (a single `$group` aggregation over
`BookingRequest`), and, as of Phase 9, real review counts (`total`/`pending`/
`published`/`rejected` — one `$group` aggregation over `Review`) — genuine statistics
from collections that now exist, not the kind of invented number Phase 7 was
explicitly told never to add ahead of one. The dashboard's "Reviews" stat card links
to `/admin/reviews?status=pending`.

## Business rules the admin UI preserves, not just the public site

- **Destinations/packages are never hard-deleted while referenced.** Deleting one that
  a `Trip` stop, a `Favorite`, or (for packages) a trip's package list still points to
  is refused with `409` — the admin UI surfaces that refusal in the delete confirmation
  dialog rather than retrying or hiding it. Unpublishing is the intended path for a
  record that's still referenced but should no longer be publicly visible.
- **Packages stay inquiry-only.** `bookingMode` isn't in the admin form, the admin
  field allowlist, or the Zod schema at all — there's no way to set it to anything
  other than the model's locked `'inquiry-only'` default through this interface, now or
  by a future accidental change to the form.
- **Package operator/pricing honesty.** An operator's `sourceUrl` must be a real
  `https://` link; nothing fabricates an operator or a price. `priceVerifiedAt` is
  preserved across an edit unless explicitly changed, and a genuine price change is
  logged as a distinct `package.price-change` audit action so a later reviewer can tell
  "the price moved" apart from "something else about this listing changed."
- **User management never creates a privilege-escalation path.** `PATCH
  /admin/users/:id/status` can only ever set `accountStatus` — never a role, and never
  for the acting administrator's own account or for another administrator (see
  `docs/SECURITY.md`'s "Admin dashboard and content management" section for the full
  list of server-side checks).

## Image uploads

Admin image uploads go through Cloudinary, configured via three environment variables
documented in `docs/DEPLOYMENT.md` and `server/.env.example`. If they're not set, upload
fails with a clear `503` — the server never fakes a successful upload — while every
other admin feature, including pasting an image URL directly (how the existing local
WebP images continue to work), keeps functioning unaffected.

## Audit log

Every destination/package/story create, update, publish/unpublish, price change, user
suspend/reactivate, and image upload/delete is recorded with the acting administrator,
a human-readable summary, and sanitized metadata — visible on `AuditLogsPage.jsx` and
the dashboard's "Recent administrative activity" panel. A logging failure never fails
the real request it was trying to log (the write is wrapped in a try/catch that only
logs to the server console on failure). This is ordinary database-level logging, not a
cryptographically tamper-proof store — no such guarantee is claimed, because the
database and infrastructure don't actually provide one.

## Booking inquiry management (Phase 8)

`BookingRequestsPage.jsx` (search/filter/pagination) and
`BookingRequestDetailPage.jsx` (full detail, status changes, operator-confirmation
recording, internal notes) — see `docs/BOOKING_REQUESTS.md` for the full lifecycle and
`docs/SECURITY.md`'s Phase 8 section for the server-side enforcement. In brief: the
status-change form only ever offers the statuses the request's current status can
actually move to, marking a request `confirmed` requires genuine confirmation details
in the same submission, cancelling an already-`confirmed` request requires an explicit
acknowledgement, and the internal-notes panel is clearly labeled "never shown to the
customer" — all of it mirroring, not just displaying, the real server-side
requirements, so a submission the server would reject is already disabled or
incomplete in the form itself.

## Review moderation (Phase 9)

`ReviewsPage.jsx` (status/destination filters, pagination, defaulting to the pending
queue) and `ReviewDetailPage.jsx` (full detail, publish, reject with a mandatory
reason, permanent delete) — see `docs/REVIEWS.md` for the full lifecycle and
`docs/SECURITY.md`'s Phase 9 section for the server-side enforcement. The
status-change actions only ever offer what the review's current status can actually
move to (mirroring, not replacing, the server's own `REVIEW_MODERATION_TRANSITIONS`
check); rejecting always requires a non-empty reason before the request is even sent.
Every publish/reject/delete is audit-logged (`review.publish`/`review.reject`/
`review.delete`), and publish/reject additionally creates an in-app notification for
the review's author (see `docs/NOTIFICATIONS.md`) — never for the acting
administrator, never for an unrelated user.

## What this phase does not do

- No real payment processing or instant booking — unchanged from before this phase,
  and unchanged by Phase 8's booking-*inquiry* system.
- No destructive account deletion — suspending/reactivating only.
- No way for an administrator to grant the `admin` role through the UI.
- No destructive deletion of a booking request — only status transitions and
  cancellation.
- No dashboard review-trend charts, no review-related notifications beyond
  publish/reject outcomes, no admin bulk-moderation action.
