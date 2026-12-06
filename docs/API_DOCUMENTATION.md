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

## Error shapes

A validation failure (`400`) includes `errors: [{ path, message }, ...]` per
`server/src/middleware/validate.js`. Other failures typically have an empty `errors`
array and rely on `message`. A `429` (rate limited) uses the same envelope shape with a
message naming the limit window.
