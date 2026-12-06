# Notifications (Phase 8, extended in Phase 9)

A generic, per-user notification model and API, introduced for booking-inquiry
lifecycle events (brief §16) but deliberately not booking-specific in its own shape —
`type`/`resourceType`/`resourceId` assume nothing about what generates a notification,
so a future feature could reuse this collection without a schema change.

## Model (`server/src/modules/notifications/notification.model.js`)

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId ref `User`, required | |
| `type` | String enum (`NOTIFICATION_TYPE_IDS`) | 7 booking-specific values (`booking.received`/`under_review`/`operator_contacted`/`awaiting_customer`/`confirmed`/`declined`/`cancelled`) plus, since Phase 9, `review.published` and `review.rejected` — added to the same enum, no new model or collection. |
| `title` | String, required, max 200 | |
| `message` | String, required, max 1000 | For admin-driven booking events, this is the real customer-visible status-history message the admin wrote — never a second, generic one. |
| `resourceType` | String, required | `BookingRequest` or, since Phase 9, `Review`. |
| `resourceId` | ObjectId, default `null` | |
| `readAt` | Date, default `null` | |
| `createdAt` | Date | `timestamps: { createdAt: true, updatedAt: false }` — a notification is never edited, only created or marked read. |

Indexes: `{userId, createdAt}` (list ordering), `{userId, readAt}` (unread-count/filter
queries).

## Creation (`createNotification()`, `notification.service.js`)

Mirrors `server/src/modules/admin/auditLog.service.js`'s `recordAuditLog` exactly:
write-and-move-on. A notification failing to write is caught and logged
(`console.error`), never allowed to roll back or fail the real request that triggered
it — the booking request was already saved, or the status already changed, before
this runs.

Called from exactly three places in `bookingRequest.controller.js`, matching the real
lifecycle events:

1. `createBookingRequest` — only on the branch that actually creates a new document.
   The idempotent-replay branch (a repeated `Idempotency-Key`) returns before this, so
   retrying the same submission never creates a second notification.
2. `cancelMyBookingRequest` — the customer's own cancellation.
3. `updateBookingRequestStatus` (admin) — every admin-driven transition
   (`under_review`/`operator_contacted`/`awaiting_customer`/`confirmed`/`declined`/
   `cancelled`), reusing the admin's own customer-visible `message`.

## API

| Method | Path | CSRF | Notes |
|---|---|---|---|
| GET | `/notifications` | — | Query: `unreadOnly` (`true`/`false`), `page`, `limit`. Returns `{ items, unreadCount, pagination }` — `unreadCount` is a real count, not derived from the current page. |
| PATCH | `/notifications/:id/read` | required | Idempotent — marking an already-read notification doesn't change its `readAt`. |
| POST | `/notifications/read-all` | required | Marks every currently-unread notification for the caller read. |

Every query and mutation is scoped to `{userId: req.user._id}` at the database level —
the same pattern `Trip`/`Favorite`/`BookingRequest` already use. Reading or marking
read another user's notification returns `404`, never `403` (no signal either way that
the id even exists).

## Testing

- `server/tests/notification.model.test.js` — defaults, required fields, enum
  validation.
- `server/tests/notifications.api.test.js` — authentication, per-user scoping,
  unread-only filtering, idempotent mark-read, cross-user isolation (`404`),
  mark-all-read, CSRF.
- `server/tests/bookingRequests.api.test.js` / `admin.bookingRequests.test.js` — direct
  assertions that the right notification `type` is created at the create/cancel/
  status-change events.
- `server/tests/admin.reviews.test.js`'s "moderation notifications" block (Phase 9) —
  publish/reject content and recipient, cross-user/admin isolation, every
  no-notification case, both reversal directions, and the simulated-failure fail-safe
  test.
- `src/services/api/notifications.test.js`, `src/notifications.test.jsx` (Phase 9) —
  the frontend adapter and Account-page panel, including both new types rendering
  correctly, read/mark-all-read, and the `/account#my-reviews` navigation.

## Review moderation notifications (Phase 9)

`createNotification()` is called from exactly one additional place,
`updateReviewModerationStatus` (`server/src/modules/reviews/review.controller.js`),
after the review's new status has been saved and the `review.publish`/`review.reject`
audit entry recorded — never before, and never for a request that didn't actually
change anything (an invalid transition, a repeat of the current status, a missing
review, failed validation, or an unauthorized caller all return earlier).

| Type | Sent when | Title | Message |
|---|---|---|---|
| `review.published` | an admin publishes a review | "Your review was published" | "Your review for {Destination} is now publicly visible." |
| `review.rejected` | an admin rejects a review | "Your review was not approved" | "Your review for {Destination} was not approved. Open My Reviews to see the reason." |

- **Recipient**: always `review.userId`, read from the saved `Review` document —
  never the admin's request body. Verified: the acting administrator and an unrelated
  bystander both receive zero notifications; two different reviewers each receive a
  notification only for their own review.
- **Destination name**: resolved server-side via a `Destination` lookup by
  `destinationId` (never trusted from the client), falling back to "this destination"
  if ever unavailable.
- **The rejection reason is never included.** It stays only on
  `Review.moderation.reason`, reachable solely through the existing authenticated
  `GET /reviews/my` — the notification message only directs the author there.
- **Fail-safe, reusing the existing service unchanged.** `createNotification()`'s own
  catch-and-log behavior means a notification failure here behaves exactly as it
  already did for booking events: the moderation response, the review's new status,
  and the audit entry are all unaffected. Verified by a test that mocks
  `Notification.create` to reject and asserts the `PATCH` still returns `200` with the
  updated status, the database write genuinely happened, the audit entry still
  exists, and the failure was still logged.
- **No email.** Review moderation outcomes are in-app notifications only; Phase 8's
  booking confirmation/status email templates and provider abstraction are untouched,
  and no new template or provider call was added for reviews.
- **A later legitimate reversal is a new event.** Publishing a previously-rejected
  review, or rejecting a previously-published one, each generate their own fresh
  notification — never reused or silently skipped.

## Frontend: the Account page "Notifications" panel (Phase 9)

No notification UI existed anywhere in the frontend before Phase 9 — this API had
never been consumed since its Phase 8 introduction. `src/services/api/notifications.js`
(adapter) and a new "Notifications" panel on the existing Account page
(`NotificationsPanel`, `src/main.jsx`) are the integration: generic by type (renders
whatever `title`/`message` the server produced, for `booking.*` or `review.*` alike,
with no type-specific switch), wired to the existing list/mark-read/mark-all-read
endpoints above, with an unread count and this page's existing loading/empty/
error-with-retry conventions. No new notification endpoint was added.

### Navigation to `/account#my-reviews`

A `review.*` notification's "View in My Reviews" control is a React Router
`<Link to="/account#my-reviews">` — a real route+hash navigation, not an invented
`link`/`url`/`actionUrl` field on the `Notification` model (which has none) and not a
bare in-page `<a href="#...">` (which would only work when already on the Account
page). Because a router `<Link>` navigation changes the URL/hash without triggering
the browser's own native scroll-to-anchor behaviour, `AccountPage` itself watches
`useLocation().hash` and scrolls the `#my-reviews` panel into view once reached.
Verified by an automated test asserting both the resulting pathname and hash after a
click (`src/notifications.test.jsx`).

## Known limitations

- No real-time delivery (push/websocket) — the frontend would need to poll
  `GET /notifications` for new ones; no polling UI was built in this phase (the
  booking-inquiry panel on the account page reads booking requests directly, not
  through this notification feed).
- No notification-preferences/opt-out mechanism.
- No site-wide notification entry point (e.g. a header bell) — the Account page's own
  panel is the only place either booking or review notifications are visible today.
  A deliberate Phase 9H scope choice, not an oversight; the `/account#my-reviews`
  navigation already behaves correctly from wherever it might eventually be surfaced.
- A live (non-mocked) simulation of a notification-service outage against a running
  dev server was not attempted in Phase 9I, to avoid any risk to the shared local
  database process — the automated, mocked test above is the evidence for the
  fail-safe requirement.
