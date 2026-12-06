# Notifications (Phase 8)

A generic, per-user notification model and API, introduced for booking-inquiry
lifecycle events (brief §16) but deliberately not booking-specific in its own shape —
`type`/`resourceType`/`resourceId` assume nothing about what generates a notification,
so a future feature could reuse this collection without a schema change.

## Model (`server/src/modules/notifications/notification.model.js`)

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId ref `User`, required | |
| `type` | String enum (`NOTIFICATION_TYPE_IDS`) | Currently 7 booking-specific values: `booking.received`/`under_review`/`operator_contacted`/`awaiting_customer`/`confirmed`/`declined`/`cancelled`. |
| `title` | String, required, max 200 | |
| `message` | String, required, max 1000 | For admin-driven booking events, this is the real customer-visible status-history message the admin wrote — never a second, generic one. |
| `resourceType` | String, required | `BookingRequest` today. |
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

## Known limitations

- No real-time delivery (push/websocket) — the frontend would need to poll
  `GET /notifications` for new ones; no polling UI was built in this phase (the
  booking-inquiry panel on the account page reads booking requests directly, not
  through this notification feed).
- No notification-preferences/opt-out mechanism.
