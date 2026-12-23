# API documentation

Base URL: `${API_PUBLIC_URL}/api/v1` (local dev: `http://localhost:4000/api/v1`).

Every response is wrapped in the same envelope (`server/src/utils/apiResponse.js`):

```jsonc
// success
{ "success": true, "message": "...", "data": { /* or [] */ } }
// failure
{ "success": false, "message": "...", "errors": [ /* optional, structured */ ] }
```

Authenticated routes use a server-managed session cookie (`ep.sid`, httpOnly) — never a
bearer token. Any state-changing request (`POST`/`PATCH`/`DELETE`) under `/auth` or
`/users` additionally requires a CSRF token (see below). All requests that need the
session cookie must be made with `credentials: 'include'` (fetch) or an equivalent
cookie-jar-enabled client.

## Health

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/health/live` | none | Always `200` if the process is up. Never touches the database. |
| GET | `/health/ready` | none | `200` if MongoDB is connected, `503` otherwise. |

## Destinations

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/destinations` | none | Query: `region`, `category`, `season`, `difficulty` (comma-separated enum lists), `q` (text search), `featured` (`true`/`false`), `sort` (`name`\|`featured`, default `name`), `page` (default 1), `limit` (default 12, max 50). Returns `{ items, pagination }`. Only `isPublished: true` destinations. |
| GET | `/destinations/featured` | none | All featured, published destinations, no pagination. |
| GET | `/destinations/:slug` | none | `404` if not found or not published. |

## Packages

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/packages` | none | Paginated list, `isPublished: true` only. See `package.validation.js` for exact filters. |
| GET | `/packages/:slug` | none | `404` if not found or not published. |

## Authentication (`/auth`)

| Method | Path | Auth | CSRF | Rate limit |
|---|---|---|---|---|
| GET | `/auth/csrf-token` | none | — | — |
| POST | `/auth/register` | none | required | 20/15min/IP |
| POST | `/auth/login` | none | required | 20/15min/IP |
| POST | `/auth/logout` | none (idempotent) | required | — |
| GET | `/auth/me` | **session required** | — | — |
| POST | `/auth/verify-email` | none | required | 20/15min/IP |
| POST | `/auth/resend-verification` | none | required | 5/hour/IP |
| POST | `/auth/forgot-password` | none | required | 5/hour/IP |
| POST | `/auth/reset-password` | none | required | 20/15min/IP |
| PATCH | `/auth/change-password` | **session required** | required | 20/15min/IP |

**`GET /auth/csrf-token`** — `data: { csrfToken }`. Call this immediately before any
mutating auth/user call and send the returned value back as an `x-csrf-token` header; the
token is bound to the current session id, so fetch a fresh one rather than caching it
across a login/logout (which change the session id).

**`POST /auth/register`** — body `{ name, email, password, confirmPassword }` (password:
8+ chars, at least one letter and one digit). `201` with `{ id, name, email }` — **does
not sign the user in**; sends a verification email and the account can't log in until
it's verified. `409` if the email is already registered.

**`POST /auth/login`** — body `{ email, password }`. `200` with the full user document
(see "User object" below) and sets the session cookie. `401` (`"Invalid email or
password."`) for a wrong password or a nonexistent account — identical either way.
`403` with `errors: [{ code: 'email_not_verified' }]` if the password was correct but the
account isn't verified yet. `403` (`"Your account is suspended."`) for a suspended
account.

**`POST /auth/logout`** — clears the session; always `200`, even with no session.

**`GET /auth/me`** — the current user (same shape as login), or `401` if not signed in.
Used by the frontend to restore auth state on page load.

**`POST /auth/verify-email`** — body `{ token }` (from the emailed link's `?token=`).
`200` on success; `400` for an invalid/expired/already-used token — no distinction given
between those cases.

**`POST /auth/resend-verification`** — body `{ email }`. Always `200` with the same
generic message, whether or not the account exists or is already verified — intentionally
uninformative to avoid account enumeration.

**`POST /auth/forgot-password`** — body `{ email }`. Same generic-response pattern as
resend-verification. If the account exists, emails a reset link valid for 1 hour.

**`POST /auth/reset-password`** — body `{ token, password, confirmPassword }`. `200` on
success (and invalidates every other session for that account); `400` for an
invalid/expired token.

**`PATCH /auth/change-password`** (authenticated) — body `{ currentPassword, newPassword,
confirmNewPassword }`. `401` if `currentPassword` is wrong. On success, every *other*
session for the account is invalidated; the session making the request stays valid.

### User object (returned by login/me/register-adjacent endpoints)

```jsonc
{
  "_id": "...",
  "name": "...",
  "email": "...",
  "role": "traveler", // or "admin"
  "accountStatus": "active", // or "suspended"
  "emailVerified": true,
  "profile": { "phone": "", "homeCity": "", "interests": [], "pace": "" },
  "createdAt": "...",
  "updatedAt": "..."
}
```

`passwordHash` and every token/hash field are never present, under any circumstances.

## Users (`/users`)

| Method | Path | Auth | CSRF |
|---|---|---|---|
| GET | `/users/me` | session required | — |
| PATCH | `/users/me` | session required | required |
| GET | `/users` | **admin only** | — |

**`GET /users/me`** — same user object as `/auth/me`.

**`PATCH /users/me`** — body `{ name?, profile?: { phone?, homeCity?, interests?, pace? } }`.
Both the top-level body and the nested `profile` object are validated with a `.strict()`
schema — any other field (`role`, `email`, `accountStatus`, `passwordHash`, any token
field) is rejected outright with `400`, not silently dropped. A partial `profile` update
only touches the keys provided; other profile fields are left as they were.

**`GET /users` (admin only)** — query `page` (default 1), `limit` (default 20, max 100).
`403` for a non-admin. Returns `{ items, pagination }`; each item has the same sanitized
shape as the user object above (no password/token fields, even though the controller
uses `.lean()` and strips them by hand as a second layer on top of the already-excluded
`select: false` fields).

## Trips (`/trips`)

Every route requires a session (`authenticate`); every one returns the same `401` as
the other authenticated routes if there's no session. A trip belongs to exactly one
account — every lookup is scoped to `{_id, userId: req.user._id}`, and `GET`, `PATCH`,
`DELETE` and `duplicate` all return an identical `404 "Trip not found."` whether the id
doesn't exist or belongs to someone else, never a `403` — a trip id alone never confirms
whose account it belongs to.

| Method | Path | CSRF | Notes |
|---|---|---|---|
| GET | `/trips` | — | Query: `page` (default 1), `limit` (default 20, max 50). Only the current user's trips, sorted by `updatedAt` desc. Returns `{ items, pagination }`. |
| POST | `/trips` | required | Body: any subset of the trip fields below. `201` with the created trip. |
| GET | `/trips/:id` | — | `400` for a malformed id (not a 24-char hex string), `404` if not found/not yours. |
| PATCH | `/trips/:id` | required | Body: any subset of the trip fields below — only the fields sent are changed; everything else is left as-is. `userId` is never a settable field (rejected outright by the `.strict()` schema, not silently ignored). |
| DELETE | `/trips/:id` | required | Hard delete. `404` if not found/not yours. |
| POST | `/trips/:id/duplicate` | required | Creates a brand-new trip with the same content — fresh `_id`, fresh day/stop ids, no copied `sourceLocalId`/timestamps. `201` with the duplicate. |
| POST | `/trips/import` | required | Guest-data migration — see below. |

**Trip fields** (all optional on create/update; create fills in the model's own
defaults for anything omitted): `title`, `startCity`, `startDate` (`YYYY-MM-DD` or
empty), `season`, `groupSize`, `budgetTarget`, `style`, `interests` (string array),
`notes`, `days` (see below), `costs` (`{ roomRate, rooms, foodPerPersonPerDay,
transport, activities, other, contingencyPct }`, all numbers), `packages` (`[{
packageId, quantity }]`).

**`days`** — `[{ id, notes, stops: [{ id, destinationSlug, note }] }]`. Every
`destinationSlug` across every day is resolved against the real `Destination`
collection in one batched query; if any slug doesn't resolve, the whole request is
rejected with `400 "Unknown destination(s): ..."` (create/update) — the response
attaches `destinationId`/`destinationName` to each stop once resolved.

**`POST /trips/import`** — body `{ trips: [{ id, ...trip fields }] }` (max 200). Each
local trip's own `id` becomes `sourceLocalId`, which is uniquely indexed per user — so
importing the same local trip twice, including two concurrent import requests, is
reported as already-imported rather than creating a duplicate. Every item in the batch
is attempted independently: one trip with an unresolvable destination is reported as
failed without aborting the rest. `200` with:

```jsonc
{
  "imported": [{ "sourceLocalId": "...", "tripId": "...", "trip": { /* full trip */ } }],
  "skipped":  [{ "sourceLocalId": "...", "tripId": "...", "reason": "Already imported." }],
  "failed":   [{ "sourceLocalId": "...", "reason": "Unknown destination(s): ..." }]
}
```

## Favorites (`/favorites`)

Every route requires a session; same `401` pattern as above. A favourite belongs to
exactly one account.

| Method | Path | CSRF | Notes |
|---|---|---|---|
| GET | `/favorites` | — | Returns `{ items }` — full destination records for the current user's favourites (plus `favoritedAt`), no pagination (dataset is small). |
| POST | `/favorites/:destinationSlug` | required | `404` if the slug doesn't resolve to a published destination. Idempotent — favouriting an already-favourited destination (including a race between two concurrent requests) returns the existing favourite instead of erroring. |
| DELETE | `/favorites/:destinationSlug` | required | Idempotent — removing a favourite that doesn't exist is a no-op, always `200`. |

## Stories (`/stories`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/stories` | none | Query: `category` (enum), `q` (text search), `featured` (`true`/`false`), `page` (default 1), `limit` (default 20, max 50). Only `isPublished: true` stories. |
| GET | `/stories/:slug` | none | `404` if not found or not published. |

## Reviews (`/reviews`) — Phase 9

Destination ratings/reviews. Full lifecycle, aggregation, and privacy rules in
`docs/REVIEWS.md`.

| Method | Path | Auth | CSRF | Notes |
|---|---|---|---|---|
| GET | `/reviews/destination/:slug` | none | — | Query: `page` (default 1), `limit` (default 10, max 50), `sort` (`newest`\|`highest`\|`lowest`). Published reviews only, plus a real `summary` (`average`/`count`/`distribution`) over every published review, independent of the page shown. `404` if the destination doesn't exist or isn't published. |
| POST | `/reviews` | session | required | Body (`.strict()`): `destinationSlug`, `rating` (integer 1–5), `title` (optional, ≤120), `body` (optional, ≤2000) — a rating alone is valid. No `userId`/`destinationId`/`status`/`moderation` accepted. `404` if the destination doesn't resolve to a published one; `409` on a duplicate review (backed by a real unique index, not just an app-level check). Rate-limited: 5/hour per account, 20/hour per IP. |
| GET | `/reviews/my` | session | — | Query: `page`, `limit` (max 50). The caller's own reviews, every status, with `rejectionReason` populated only when `status: 'rejected'` — the only place this endpoint ever appears for a customer. |
| PATCH | `/reviews/:id` | session, owner-only | required | Body (`.strict()`): at least one of `rating`/`title`/`body`. Always resets `status` to `'pending'` and clears `moderation`. `404` for a missing or foreign-owned review (never `403`). |
| DELETE | `/reviews/:id` | session, owner-only | required | Hard delete. `404` for a missing or foreign-owned review. |

## Booking requests (`/booking-requests`) — Phase 8

Every route requires a session; same `401` pattern as `/trips`/`/favorites`. A
genuine inquiry workflow, never a reservation — see `docs/BOOKING_REQUESTS.md`.

| Method | Path | CSRF | Notes |
|---|---|---|---|
| POST | `/booking-requests` | required | Body: `packageSlug`, `startDate`/`endDate` (`YYYY-MM-DD`), `travelerCount` (1–50), `flexibleDates`, `customerPhone` (required unless `preferredContactMethod` is `email`), `preferredContactMethod`, `additionalRequirements`. `.strict()` — no package/price/operator/status field is accepted. Optional `Idempotency-Key` header (`/^[a-zA-Z0-9_-]{1,100}$/`); replaying the same key for the same user returns the original request (`200`) instead of creating a new one (`201`). `404` if the package slug doesn't resolve to a published package; `400` if `availabilityStatus` is `'unavailable'`. |
| GET | `/booking-requests/my` | — | Query: `page`, `limit`. Only the current user's requests, newest first. `adminNotes` is never present in the response. |
| GET | `/booking-requests/:id` | — | `400` malformed id, `404` if not found or not yours (identical either way — never `403`). |
| POST | `/booking-requests/:id/cancel` | required | Body: `{ reason? }`. `409` if the request's current status isn't customer-cancellable (excludes `confirmed`). |

## Notifications (`/notifications`) — Phase 8

Every route requires a session. Every query/mutation is scoped to the current user.

| Method | Path | CSRF | Notes |
|---|---|---|---|
| GET | `/notifications` | — | Query: `unreadOnly` (`true`/`false`), `page`, `limit`. Returns `{ items, unreadCount, pagination }`. `type` is one of `NOTIFICATION_TYPE_IDS` — `booking.*` (Phase 8) or, since Phase 9, `review.published`/`review.rejected`. |
| PATCH | `/notifications/:id/read` | required | Idempotent. `404` for another user's notification. |
| POST | `/notifications/read-all` | required | Marks every currently-unread notification for the caller read. |

## Admin (`/admin`) — Phase 7

Every route below requires `authenticate` **and** `authorize('admin')`: an
unauthenticated request gets `401`, an authenticated non-admin gets `403`. Every
mutating route additionally requires CSRF. Frontend route protection is UX only —
these checks are the real, independent security boundary.

| Method | Path | CSRF | Notes |
|---|---|---|---|
| GET | `/admin/dashboard` | — | Real aggregate counts: `users` (`total`/`active`/`suspended`), `destinations`/`packages`/`stories` (`total`/`published`/`unpublished`), `bookingRequests` (`total` plus a count per status, and the 5 most recent — Phase 8, a real aggregation over `BookingRequest`), `reviews` (`total`/`pending`/`published`/`rejected` — Phase 9, one aggregation over `Review`), `recentActivity` (last 10 audit-log entries). Nothing hardcoded. |
| GET | `/admin/destinations` | — | Query: `region`, `q`, `featured`, `isPublished`, `sort` (`name`\|`featured`\|`updatedAt`), `page`, `limit`. Every destination regardless of publication status. |
| GET | `/admin/destinations/:id` | — | By ObjectId, not slug. `400` malformed id, `404` not found. |
| POST | `/admin/destinations` | required | Full destination schema (see `docs/DATABASE_SCHEMA.md`). Duplicate slug → `400`, not `500`. |
| PATCH | `/admin/destinations/:id` | required | Partial update, explicit allowlist. Changing `isPublished` logs a distinct `destination.publish`/`destination.unpublish` audit action instead of the generic `destination.update`. |
| DELETE | `/admin/destinations/:id` | required | Hard delete. Refused with `409` if any `Trip` stop, `Favorite`, or (Phase 9) `Review` still references it — unpublish instead. |
| GET/POST/PATCH/DELETE | `/admin/packages[/:id]` | required for mutations | Same shape as destinations. Operator `sourceUrl` must be `https://`. `bookingMode` cannot be set through this endpoint at all — the field isn't in the admin allowlist or Zod schema, so it stays permanently `'inquiry-only'`. A `priceAmount` change logs `package.price-change` instead of `package.update`. Delete refused `409` if any `Trip` still references the package's slug, or (Phase 8) any `BookingRequest` still references its `_id`. |
| GET/POST/PATCH/DELETE | `/admin/stories[/:id]` | required for mutations | Full story schema (see `docs/DATABASE_SCHEMA.md`). `publishedAt` is set the first time a story becomes published, not re-set on every edit. |
| GET | `/admin/users` | — | Query: `q` (name/email search), `role`, `accountStatus`, `page`, `limit`. Same sanitized user shape as `GET /users`. |
| GET | `/admin/users/:id` | — | `404` if not found. |
| PATCH | `/admin/users/:id/status` | required | Body: `{ accountStatus: 'active'\|'suspended' }` only — `.strict()`, no other field (including `role`) is accepted. `400` if the target is the acting administrator's own account. `403` if the target is another administrator. Logs `user.suspend`/`user.reactivate`. A suspended account is rejected by `authenticate` on its very next request. |
| POST | `/admin/images` | required | Multipart, field name `image`. 5MB limit. The uploaded bytes are sniffed (magic bytes, not just the declared extension/`Content-Type`) and rejected with `400` unless genuinely JPEG/PNG/WebP. `503` if Cloudinary isn't configured — never a faked success. `201` with `{ url, provider, providerPublicId, width, height, format }`. |
| DELETE | `/admin/images` | required | Query: `publicId`. Refused `409` if any `Destination.images[]` still references it. `503` if Cloudinary isn't configured. |
| GET | `/admin/audit-logs` | — | Query: `resourceType`, `action`, `page`, `limit`. Returns `{ items, pagination }`; each item has `summary`, `action`, `resourceType`, `resourceId`, `actor: { id, name, email } \| null`, `createdAt`, `metadata`. |
| GET | `/admin/booking-requests` | — | Query: `q` (reference/customer name/email), `status`, `packageSlug`, `dateFrom`/`dateTo` (`YYYY-MM-DD`, filters on `startDate`), `sort` (`newest`\|`oldest`\|`startDate`), `page`, `limit`. |
| GET | `/admin/booking-requests/:id` | — | Full detail, including `adminNotes` — the only endpoint that ever returns this field. |
| PATCH | `/admin/booking-requests/:id/status` | required | Body: `status`, `message` (required, customer-visible), `confirmation` (required when `status: 'confirmed'`: `method`, `reference`, `confirmedAt`, `internalExplanation`), `operatorCancellationConfirmed` (required `true` when moving an already-`confirmed` request to `cancelled`). `409` if the transition isn't allowed by `BOOKING_STATUS_TRANSITIONS`; `400` if a required confirmation/acknowledgement is missing. Creates a `Notification` and sends a status-update email to the customer. |
| POST | `/admin/booking-requests/:id/notes` | required | Body: `{ note }`. Appends to `adminNotes` — never visible to the customer. |
| GET | `/admin/reviews` | — | Query: `status` (`pending`\|`published`\|`rejected`\|`all`, default `pending`), `destinationSlug` (exact match — an unknown slug returns an explicit empty page, not `404`), `page`, `limit` (max 50). Items carry only `{id, rating, title, body, status, createdAt, updatedAt, author: {id, name}, destination: {id, name, slug}, moderation}` — never a populated document. |
| GET | `/admin/reviews/:id` | — | Same item shape as the list. `400` malformed id, `404` not found. |
| PATCH | `/admin/reviews/:id/status` | required | Body (`.strict()`): `{status: 'published'}` or `{status: 'rejected', reason}` (reason mandatory, trimmed, non-empty, ≤500 chars). No `moderatedByAdminId`/`moderatedAt`/`userId`/`destinationId`/`moderation` accepted — moderator identity/timestamp always come from the session/server clock. `409` for an invalid transition or resubmitting the current status. **Response is `review.toObject()`** (`_id`, raw `userId`/`destinationId`) — a different shape than the list/detail view above; see `docs/REVIEWS.md` §7. Creates a `review.publish`/`review.reject` audit entry and a `review.published`/`review.rejected` notification for the author (fail-safe — a notification failure never fails this request). |
| DELETE | `/admin/reviews/:id` | required | Permanent. Destination and author account untouched. Creates a `review.delete` audit entry; no notification. |

### Enquiry CSV report — D2

`GET /admin/reports/enquiries.csv` — admin only (`401`/`403` as above), read-only,
no CSRF. It writes nothing, including no audit-log entry.

| Query | Required | Meaning |
|---|---|---|
| `from`, `to` | yes | Real `YYYY-MM-DD` dates, inclusive, matched against the **submission** time as calendar days in Pakistan (Asia/Karachi, UTC+05:00). At most 366 days. |
| `type` | no | `all` (default), `booking` or `supplier`. |
| `status` | no | A status valid for the chosen `type`. With `all`, a status that only one record type has returns only that type. |

Any other parameter or invalid value is `400`. More than 5,000 matching records is
`422`; the report is never silently truncated.

The response is `text/csv; charset=utf-8` (with a byte-order mark), sent as an
attachment with `Cache-Control: no-store, private` and `X-Report-Row-Count`. No
match gives a header row only. Fields are RFC 4180 quoted, and text that a
spreadsheet could run as a formula is prefixed with `'`.

Columns: record type, reference, status, submitted time (`+05:00`), requested
start and end dates, flexible dates, travellers, and subject (package title, or
supplier business type). Customer, operator and supplier names, emails, phones,
free-text requirements, notes and internal ids are never loaded or exported.

The admin UI is at `/admin/reports`, linked from the booking-inquiry and
supplier-enquiry lists.

## Traveller document centre — D2

`/account/documents` is a frontend route, linked from `/account`. It lists the
signed-in traveller's own records through the existing `GET /booking-requests/my`
and `GET /supplier-enquiries/my` endpoints (20 per page) and links to the existing
printable summaries at `/account/inquiries/:id` and `/account/enquiries/:id`.
Guests are asked to sign in and no owner endpoint is called.

These summaries are not receipts, tickets or booking confirmations. They can be
printed from the browser. Generated PDF download is **pending** (D1b): it needs a
pinned PDF library and a licensed Urdu font.

## Error shapes

A validation failure (`400`) includes `errors: [{ path, message }, ...]` per
`server/src/middleware/validate.js`. Other failures typically have an empty `errors`
array and rely on `message`. A `429` (rate limited) uses the same envelope shape with a
message naming the limit window.
