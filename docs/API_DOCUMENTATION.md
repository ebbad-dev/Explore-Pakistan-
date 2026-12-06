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

## Error shapes

A validation failure (`400`) includes `errors: [{ path, message }, ...]` per
`server/src/middleware/validate.js`. Other failures typically have an empty `errors`
array and rely on `message`. A `429` (rate limited) uses the same envelope shape with a
message naming the limit window.
