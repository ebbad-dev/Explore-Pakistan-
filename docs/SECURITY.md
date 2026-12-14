# Security

What's in place, why, and what's explicitly not covered yet. Written against the
Phase 5 (authentication) implementation — see `docs/AUTHENTICATION.md` for the auth flows
themselves; this file is about the cross-cutting protections.

## Transport and headers

- `helmet()` (`server/src/app.js`) sets the standard security headers (CSP, HSTS,
  `X-Content-Type-Options`, `X-Frame-Options`, etc.) on every response, defaults mostly
  unmodified.
- `app.set('trust proxy', 1)` — required behind a reverse proxy (Render) for correct
  secure-cookie detection and rate-limit IP resolution; without it, every request looks
  like it's coming from the proxy's own address.
- Cookies are `httpOnly` always, and `secure` whenever `NODE_ENV=production` — never sent
  over plain HTTP in production.

## CORS

`server/src/app.js`'s `cors()` configuration is an **explicit allowlist**
(`FRONTEND_ORIGINS`, comma-separated), not a wildcard — `credentials: true` on a CORS
response requires an explicit origin, and the browser rejects `Access-Control-Allow-
Origin: *` combined with credentials outright, so a wildcard wasn't an option here even
before the security reasoning. Requests with no `Origin` header (same-origin, curl, server-
to-server) are allowed through; anything with an `Origin` not on the list is rejected.

**Known rough edge**: a rejected origin currently surfaces as a plain `500` (the `cors`
middleware's rejection callback throws, pre-existing from before Phase 5, not something
this phase introduced or fixed) rather than a clean `403`. This does not weaken the
protection itself — no `Access-Control-Allow-Origin` header is sent either way, so the
browser still refuses to let the disallowed page's script read the response — it's purely
a status-code/logging cleanliness issue, verified directly:

```
$ curl -s -i -H "Origin: http://evil.example.com" https://.../api/v1/auth/csrf-token
HTTP/1.1 500 Internal Server Error
(no Access-Control-Allow-Origin header present)
```

## CSRF

Double-submit cookie pattern via `csrf-csrf`, bound to the session id (see
`docs/AUTHENTICATION.md`'s CSRF section for the mechanics). Every state-changing
`/auth/*` and `/users/*` route requires it; read-only `GET` routes don't.

Verified against a real running server (not just the in-process test suite): a login
attempt with a valid session cookie but no `x-csrf-token` header is rejected —

```
{"success":false,"message":"invalid csrf token","errors":[]}
```

## Session fixation

`req.session.regenerate()` on every successful login issues a brand-new session id before
any identity is attached to it, so a session id an attacker set in the victim's browser
before login (classic fixation) is simply a different, unauthenticated session after the
real login completes.

## Account enumeration

Login, resend-verification, and forgot-password all return identical responses regardless
of whether the underlying account exists (see `docs/AUTHENTICATION.md` for exact wording).
Login additionally pays the same Argon2 cost for a nonexistent account as it would for a
wrong password, so response timing doesn't leak which case occurred either.

## Password storage

Argon2id via the `argon2` package's defaults. Never returned by any query by default
(`select: false` on the schema field) and stripped from every serialized response by the
model's `toJSON`/`toObject` transform even if a query explicitly re-selects it — two
independent layers, not relying on either one alone.

## Rate limiting

`express-rate-limit`, per-route instances (a shared instance across unrelated routes was
an actual bug caught and fixed during development — see `docs/IMPLEMENTATION_PROGRESS.md`):

| Scope | Limit |
|---|---|
| All `/api/*` | 300 requests / 15 min / IP |
| `/auth/register`, `/auth/login`, `/auth/verify-email`, `/auth/reset-password`, `/auth/change-password` | 20 / 15 min / IP |
| `/auth/resend-verification` | 5 / hour / IP |
| `/auth/forgot-password` | 5 / hour / IP (separate counter from resend-verification) |

Disabled under `NODE_ENV=test` so the automated test suite's own request volume doesn't
self-throttle; a dedicated test (`server/tests/auth.rate-limit.test.js`) exercises the real
(non-skipped) limiter configuration in isolation to confirm it actually throttles.

## Input validation

Every request body/query is validated with Zod before it reaches a controller
(`server/src/middleware/validate.js`). The user-profile update schema is `.strict()` so an
unrecognized field (an attempt to inject `role`, `email`, `accountStatus`, `passwordHash`,
or any token field) is rejected outright with `400`, rather than silently dropped — a
caller probing for an injection point gets an explicit rejection, and the controller
additionally never does `$set: req.body` regardless, building the update object
field-by-field from an explicit allowlist.

## Secrets handling

- `SESSION_SECRET` has no insecure default — the server refuses to start without it
  (`server/src/config/env.js`).
- `server/.env` is git-ignored (verified via `git check-ignore -v server/.env`) and never
  committed.
- Nothing secret is ever logged — not the session secret, not passwords (not even in the
  admin-bootstrap CLI's prompts), not password reset/verification tokens (only their SHA-256
  hashes are stored; the plaintext only ever exists in the one email it's sent in).

## Resource ownership (Phase 6 — trips and favourites)

Trips and favourites each belong to exactly one account, and the same pattern is applied
everywhere one is looked up, changed, or removed:

- Every query filters on `{..., userId: req.user._id}` at the database level — there is
  no "fetch then check owner in application code" step that could be forgotten on one
  route and not another.
- `GET /trips/:id`, `PATCH /trips/:id`, `DELETE /trips/:id`, and `POST /trips/:id/
  duplicate` all return an **identical `404`** whether the id doesn't exist at all or
  belongs to a different account — never a `403`. A `403` would confirm the id is valid
  and just not yours; the uniform `404` gives an attacker no signal either way (the same
  account-enumeration-defense reasoning as Phase 5's login/resend-verification
  responses).
- `userId` is never accepted from a request body on any trip/favourite route — the
  create/update Zod schemas are `.strict()`, so sending an extra `userId` field is
  rejected outright with `400` rather than silently ignored (verified by a dedicated
  test: `POST /trips` with a `userId` in the body creates nothing and returns `400`).
  Ownership is set exclusively from `req.user._id`, derived from the session.
- Verified against a real end-to-end run, not just the mocked test suite (see
  `docs/IMPLEMENTATION_PROGRESS.md`'s Phase 6 milestone H): a second real user, logged
  in against the actual dev database, received `404` for both a direct `GET` and a
  direct `DELETE` of the first user's real trip id, and the first user's trip was
  confirmed unchanged afterward.

## Duplicate-safety under concurrency (Phase 6)

- **Favourites**: `{userId, destinationId}` has a real unique index at the database
  level, not just an application-level check-then-insert. The controller catches the
  resulting `E11000` duplicate-key error and treats it as success rather than an error —
  verified with a test that fires two concurrent `POST /favorites/:slug` requests for
  the same user/destination and confirms exactly one favourite document exists
  afterward.
- **Guest-trip import**: `{userId, sourceLocalId}` has a unique index too (partial — it
  only applies when `sourceLocalId` is a string, so ordinary trips are unaffected). The
  import controller checks for an existing match before creating, *and* catches
  `E11000` as a fallback for the race where two import requests for the same local trip
  arrive concurrently — verified with an equivalent concurrent-request test. Either way
  the second request is reported as "already imported," never a duplicate trip.

## Admin dashboard and content management (Phase 7)

- Every `/api/v1/admin/*` route requires both `authenticate` and `authorize('admin')` —
  an unauthenticated request gets `401`, an authenticated traveler gets `403`. Frontend
  route protection (`src/admin/AdminApp.jsx`'s `RequireAdmin`) is UX only: it hides the
  admin UI from a signed-out or non-admin visitor, but every admin API call is
  independently and unconditionally re-checked server-side regardless of what the
  frontend did or didn't show.
- There is no public administrator-registration endpoint and none was added. The only
  way to create an administrator account remains `server/src/scripts/createAdmin.js`,
  run directly against the database — unchanged from Phase 5. No admin-facing form lets
  one administrator grant another account the `admin` role.
- `PATCH /api/v1/admin/users/:id/status` only ever accepts `accountStatus`
  (`.strict()` Zod schema) — there is no field path by which a request to this endpoint
  could also change a role. It additionally refuses, server-side: an administrator
  changing their own account's status (`400`), and suspending or reactivating *another*
  administrator through this traveler-management action (`403`). A suspended account is
  rejected by the pre-existing `authenticate` middleware on its very next request —
  verified by a test that suspends a signed-in traveler mid-session and confirms their
  next authenticated request fails.
- Every destination/package/story mutation uses an explicit field allowlist
  (`pickXFields()`), never `$set: req.body` — the same pattern Phase 5/6 established for
  user/trip/favourite writes.
- Hard deletion of a `Destination` is refused (`409`) while any `Trip` stop or
  `Favorite` still references it; a `Package` while any `Trip` still references its slug.
  Both prefer unpublishing a referenced record over breaking historical data.
- **Administrative audit log** (`AuditLog` model, `recordAuditLog()` service): records
  every destination/package/story create/update/publish/unpublish/delete, every price
  change, every user suspend/reactivate, and every image upload/delete, with the acting
  administrator's user id, a human-readable summary, and sanitized metadata. Logging
  failures are swallowed (caught and only `console.error`'d) so a logging problem can
  never fail the real request. A denylist (`FORBIDDEN_METADATA_KEYS`) strips anything
  that looks like a password/token/session field from metadata as defense-in-depth, on
  top of the fact that no caller ever passes those fields in to begin with. Audit
  records are not editable through any admin CRUD endpoint — there is no
  update/delete route for them at all. `GET /api/v1/admin/audit-logs` is paginated and
  filterable by `resourceType`/`action`. This is ordinary database-level logging, not a
  tamper-proof or append-only store — no claim of cryptographic immutability is made,
  since the infrastructure does not actually enforce one.
- **Image uploads** (`server/src/services/images/`): admin-only, behind the same
  `authenticate`+`authorize('admin')`+CSRF stack as every other mutating admin route.
  - Requires three environment variables, all optional and all-or-nothing:
    `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (see
    `server/.env.example`). When any is missing, uploads fail honestly with `503` —
    the server never fakes a successful upload, and every other admin feature (manually
    pasting an image URL, including the existing local WebP references) keeps working
    unaffected.
  - The declared file extension and `Content-Type` are never trusted alone — the
    uploaded bytes are sniffed with `file-type`'s magic-byte detection, and anything that
    isn't genuinely JPEG, PNG or WebP is rejected with `400`, even if its filename or
    declared MIME type claims otherwise (verified by a test that uploads a plain-text
    buffer named `totally-a-photo.png`).
  - Upload size is capped at 5MB via `multer`'s `limits.fileSize`; an oversized upload
    is rejected before ever reaching Cloudinary or the file-type check.
  - Image binaries are never stored in MongoDB — only the provider's secure HTTPS
    delivery URL and `providerPublicId` (on `Destination.images[]`, which already had
    these fields from Phase 2/the original schema).
  - `DELETE /api/v1/admin/images` is refused (`409`) if any `Destination` still
    references the given `providerPublicId` — the same "detach before delete"
    philosophy as destination/package deletion, preventing a published destination's
    photo from silently breaking.
  - No upload is logged to the audit log unless it actually succeeds (rejected uploads —
    wrong content, no file, oversized — record nothing).

## Booking inquiries and notifications (Phase 8)

- **No guest booking.** Every `/booking-requests` and `/notifications` route requires
  `authenticate` — there is no anonymous inquiry endpoint, per the brief's explicit
  scope limit.
- **Never trusts client-submitted package data.** `POST /booking-requests` accepts
  only a package *slug*; the server resolves the real `Package` document and builds
  the `packageSnapshot` itself. `customerName`/`customerEmail` come from the
  authenticated session, never the request body. The create/cancel schemas are
  `.strict()` — an attempt to also send `userId`, `requestNumber`, `status`, any
  price/operator field, or `confirmation` data is rejected outright (`400`), not
  silently dropped (verified by a dedicated test).
- **No path to fake instant booking.** `bookingMode` isn't in any admin allowlist or
  Zod schema anywhere — it stays permanently `'inquiry-only'`, unchanged since Phase 7.
- **A request can only reach `confirmed` with genuine operator confirmation attached
  in the same request.** `PATCH /admin/booking-requests/:id/status` requires a
  `confirmation` object when the target status is `confirmed`; there is no way to
  reach it by merely viewing the request, changing it to "under review", or recording
  that the operator was contacted. Every transition is checked against an explicit,
  server-side-only matrix (`BOOKING_STATUS_TRANSITIONS`) — the frontend/admin UI only
  ever offers what that matrix allows, but the server re-validates independently of
  what was offered. Cancelling an already-`confirmed` request requires an additional
  explicit `operatorCancellationConfirmed: true` acknowledgement.
- **Cross-user isolation** follows the exact `Trip`/`Favorite` precedent: `GET`/
  `cancel` on another user's booking request, or marking another user's notification
  read, returns the identical `404` as a nonexistent one, never `403`.
- **`adminNotes` is never exposed to a customer.** Every customer-facing query
  explicitly excludes it (`.select('-adminNotes')`), and the one response path that
  can't use `.select()` (the freshly-created document) strips it via a shared
  `toCustomerView()` helper — not a per-call-site convention that could be forgotten,
  a single enforcement point every customer-facing controller function goes through.
- **Idempotency is a real database constraint, not just application logic.** The
  `Idempotency-Key` header is validated against a strict pattern before use; a replay
  returns the original request's own response. The underlying uniqueness is a partial
  compound index on `{userId, idempotencyKey}` — unique per user, never applied to a
  request created without a key, mirroring `Trip.sourceLocalId`'s existing pattern.
- **Email/notification failures never roll back a saved request.** Both
  `createNotification()` and the booking controller's `safeSendEmail()` wrapper catch
  and log their own failures rather than ever failing or rolling back the real
  request/status-change that triggered them (verified by a test that forces the email
  provider to reject and confirms the booking request is still saved).
- **Package deletion is refused if any booking request references it** (`409`,
  extending the Phase 7 `Trip`-reference guard) — `prefer unpublishing` applies to a
  package with inquiry history exactly as it already did for one with trip history.
- **No destructive deletion of a `BookingRequest`** — only status transitions
  (including cancellation) exist; there is no delete endpoint for this collection.

## Destination reviews and moderation (Phase 9)

- **Ownership is server-resolved, never client-supplied.** `userId` on a new review is
  always `req.user._id`; `destinationId` is resolved server-side from a `destinationSlug`
  the client sends — `POST /reviews` and the edit/status schemas are all `.strict()`, so
  an attempt to also send `userId`, `destinationId`, `status`, or `moderation` is
  rejected outright (`400`), not silently dropped.
- **Cross-user mutation is prevented by database query scoping, not an application
  check after the fact.** `PATCH`/`DELETE /reviews/:id` are scoped to
  `{_id: req.params.id, userId: req.user._id}` at the query level — a missing review
  and a foreign-owned one return the identical `404`, never `403` (which would confirm
  the id exists but belongs to someone else).
- **The duplicate-review guard is a real database constraint.** The unique
  `{userId, destinationId}` index on `Review`, not just an application-level existence
  check, is what makes two concurrent submissions for the same user+destination
  impossible — `POST /reviews` catches the resulting `E11000` and returns a clean
  `409`. Verified under genuine concurrency (`Promise.all`) in
  `server/tests/reviews.api.test.js`.
- **Public responses expose only explicitly selected fields.** The public
  destination-review listing never returns a user id, email, or moderation data — only
  `authorName` (resolved via a scoped `.populate({path: 'userId', select: 'name'})`),
  never the full `User` document. The admin review list/detail follow the same
  explicit-selection pattern for both author and destination.
- **The rejection reason is private by construction.** It exists only in
  `Review.moderation.reason` and is returned by exactly two endpoints:
  `GET /reviews/my` (scoped to the caller, their own review only) and the admin review
  endpoints. It is never present in the public destination-review response, and never
  duplicated into a `review.rejected` notification's text.
- **Every admin review-moderation route requires `authenticate` *and*
  `authorize('admin')`**, applied once at the `adminRouter` level — the same boundary
  every other admin resource uses. A traveler calling any `/admin/reviews*` route gets
  `403`. Frontend route hiding (`RequireAdmin`) is UX only.
- **Moderator identity and timestamp always come from the server, never the request
  body.** `PATCH /admin/reviews/:id/status`'s schema rejects `moderatedByAdminId`/
  `moderatedAt` outright if sent; the controller sets them from `req.user._id` and
  `new Date()`.
- **Only an explicit, server-side transition matrix is honored.**
  `REVIEW_MODERATION_TRANSITIONS` permits `pending→published`, `pending→rejected`,
  `published→rejected`, and `rejected→published` only; any other target — including
  the review's own current status — is `409`, never a silent no-op the client could
  mistake for a fresh action.
- **A rejection reason is mandatory and validated**, not merely encouraged: non-empty
  after trimming (so whitespace-only is rejected), ≤500 characters, required whenever
  `status: 'rejected'` is submitted.
- **Unauthorized or invalid requests never create a side effect.** No audit-log entry
  and no notification is ever created for a failed validation, a missing review, an
  invalid transition, a repeat of the current status, an unauthorized caller, or a
  review deletion — verified explicitly by tests asserting a `0` count in each case.
- **User-generated review text is rendered as ordinary React text.** No
  `dangerouslySetInnerHTML`, no Markdown/HTML interpretation, and no automatic
  URL-linkification exist anywhere a review's `title`/`body` is displayed.
- **Review submission is rate-limited** beyond the general per-route pattern: 5 per
  account per hour (keyed on the authenticated user, not IP) plus a broader 20/hour
  per-IP limiter, both skipped only under `NODE_ENV=test` and proven in isolation so
  the throttling itself is real, not merely configured.
- **Notification recipient isolation mirrors `Trip`/`Favorite`/`BookingRequest`.** The
  recipient is always `review.userId`, read from the saved document — tests confirm an
  acting administrator and an unrelated bystander both receive zero notifications for
  someone else's review, and that two different authors each receive a notification
  only for their own.
- **A notification failure can never fail, partially apply, or roll back a moderation
  action.** `createNotification()` (the existing Phase 8 fail-safe service, reused
  unchanged) catches and logs its own errors; the moderation `PATCH` response, the
  `Review` document's new status, and the `review.publish`/`review.reject` audit entry
  are all already committed before the notification attempt and remain unaffected by
  its outcome (verified by a test that mocks `Notification.create` to reject).
- **No review email delivery exists.** Phase 8's booking confirmation/status emails
  and provider abstraction are untouched; review moderation outcomes are in-app
  notifications only.
- **Destination deletion is refused while a review references it** (`409`, the same
  reference-counting "unpublish instead" pattern as `Trip`/`Favorite`/`BookingRequest`
  references) — reviews are never cascade-deleted to make room for a destination
  delete.

## Known limitations (not addressed in this phase)

- No account lockout beyond per-IP rate limiting.
- No multi-factor authentication.
- No email-change flow (rejected outright by the profile-update endpoint).
- No real account-deletion endpoint — the frontend's "reset this device" only clears local
  browser state and signs out; it does not delete the account, and its copy says so.
- Production's cookie/domain arrangement (Netlify + Render being different registrable
  domains) is a deployment decision still open — see `docs/AUTHENTICATION.md`'s "Cookie and
  domain assumptions". Local development is unaffected (same registrable domain,
  different port).
- (Phase 6, superseded by Phase 13) Membership trip-count limits (e.g. "Explorer plan:
  up to 3 trips") were enforced only in the frontend through Phase 12 — there was no
  server-side cap on how many trips an authenticated account could create. **As of
  Phase 13, this is real, server-side enforcement**: `assertTripLimit` in
  `server/src/modules/memberships/membership.service.js` is called from
  `trip.controller.js`'s `createTrip`, `duplicateTrip`, and per-item inside
  `importTrips`'s batch-import loop, against the account's actual current entitlement
  (`getPlanForUser`, which treats a missing or lapsed `Membership` row as the free
  Explorer plan, never a client-supplied value). A request that would exceed the plan's
  trip limit is rejected with a `403`, not silently accepted and only hidden in the UI.
  **Collection limits remain a frontend-only UX nudge** — collections have no
  server-side persistence at all yet (still `usePersistentState`/localStorage only), so
  there is nothing for a server-side collection-limit check to enforce against; this is
  a deliberate, explicitly documented scope boundary (see `docs/PHASE_13_AUDIT.md`),
  not an oversight.
- (Phase 9) There is no site-wide notification entry point (e.g. a header bell) — the
  only place a signed-in customer sees their notifications, including
  `review.published`/`review.rejected`, is the Account page's own "Notifications"
  panel. This was Phase 9H's deliberate scope choice. The panel's "View in My Reviews"
  link is a real `/account#my-reviews` route+hash navigation (not a bare in-page
  anchor), so it is already correct wherever it might be surfaced from in the future.
