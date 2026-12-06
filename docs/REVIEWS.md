# Destination reviews (Phase 9)

A customer-written, administrator-moderated rating/review system for individual
**destinations** — never packages, stories, or any other resource. See
`docs/PHASE_9_AUDIT.md` for the original read-only repository audit and the
milestone plan (9A–9I) that this document now reports the finished result of.

## 1. Overview

A signed-in traveler may leave one star rating (1–5), with an optional title and
body, for a destination. Every new review starts `pending` and is never publicly
visible until an administrator explicitly approves it. An administrator may publish,
reject (with a mandatory, author-visible reason), or permanently delete a review.
Publishing/rejecting notifies the author in-app. The public destination page shows
only published reviews and a real, dynamically-computed rating summary.

## 2. Supported product scope

**In scope (implemented):**
- One review per destination per user (rating 1–5, optional title ≤120 chars, optional
  body ≤2000 chars — a rating alone is a complete, valid review).
- Customer submit/edit/delete, own-review visibility across all three statuses, private
  rejection-reason visibility.
- Public, paginated, sortable (`newest`/`highest`/`lowest`) published-review listing
  with a real average/count/1–5 distribution, computed dynamically from live documents.
- Admin moderation queue (status/destination filters, pagination), detail view,
  publish, reject (mandatory reason), permanent delete — all audit-logged.
- Admin dashboard review statistics (`total`/`pending`/`published`/`rejected`).
- `review.published`/`review.rejected` in-app notifications to the review's author,
  fail-safe, reusing the existing Phase 8 Notification model/service/API.
- Destination deletion is refused while any review references it.

**Explicitly out of scope (not implemented, by design across every 9A–9H brief):**
- Package reviews, story comments, helpful votes, review reports.
- "Verified visit/traveler" badges — a confirmed booking is never treated as proof of
  travel.
- Review emails — in-app notification only.
- AI/LLM features, denormalized rating counters on `Destination`, a second
  notification system, a new database/microservice, or any payment/instant-booking
  logic.

## 3. Review lifecycle

```
         create                         publish
          │                      ┌────────────────────┐
          ▼                      │                     ▼
      pending ───────────────> (published or rejected, chosen by admin)
          ▲                      │                     │
          │ edit (any field)     │ reject              │ reject
          └──────────────────────┴─────────────────────┘
                                  ▲                     │
                                  └──── publish ─────────┘

      any status ──── delete (owner or admin) ────> gone (hard delete)
```

- A brand-new review is always `pending` (`Review` schema default) — a customer has no
  way to publish their own review.
- `pending → published`, `pending → rejected`, `published → rejected`, and
  `rejected → published` are the only server-accepted transitions
  (`REVIEW_MODERATION_TRANSITIONS`, `server/src/modules/reviews/review.controller.js`).
  Submitting the review's *current* status is rejected with `409`, not treated as a
  no-op.
- **Editing any field of an owned review always returns it to `pending` and clears any
  existing moderation metadata** (`updateReview`, same file) — a previously published
  or rejected review must be re-approved after its content changes. This is
  unconditional; there is no "trusted editor" exception.
- Publishing always clears a prior rejection reason (there is nothing left to be
  "rejected for"). Rejecting always requires a fresh, non-empty, ≤500-character reason.
- Deletion is a hard delete, by either the owning customer (their own review only) or
  an administrator (any review) — nothing else in the system references an individual
  `Review` document, so there is nothing to cascade.

## 4. Database schema

`server/src/modules/reviews/review.model.js`, collection `reviews`:

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId → `User` | required |
| `destinationId` | ObjectId → `Destination` | required. **No denormalized `destinationSlug`** — deliberately: `destination.controller.js`'s admin `ADMIN_FIELDS` allowlist includes `slug`, so it is not immutable, and a stale copy could silently diverge. The current destination name/slug is always resolved live via `destinationId` when needed. |
| `rating` | Number | required, integer, 1–5 (`min`/`max` + a `Number.isInteger` validator) |
| `title` | String | optional, trimmed, max 120 chars, default `''` |
| `body` | String | optional, trimmed, max 2000 chars, default `''` |
| `status` | String enum | `pending` \| `published` \| `rejected`, default `pending` |
| `moderation` | subdocument \| `null` | `{ moderatedByAdminId, moderatedAt, reason }`; `null` while `pending`. Required (schema-level) whenever present; a `pre('validate')` hook additionally requires it to be *present* when `status === 'rejected'`. |
| `createdAt`/`updatedAt` | Date | `timestamps: true` |

## 5. MongoDB indexes

```js
reviewSchema.index({ userId: 1, destinationId: 1 }, { unique: true }); // the real duplicate-review guard
reviewSchema.index({ destinationId: 1, status: 1, createdAt: -1 });    // public destination-review listing
reviewSchema.index({ status: 1, createdAt: -1 });                      // admin moderation queue
```

The unique `{userId, destinationId}` index is the actual, concurrency-safe
duplicate-prevention mechanism — `POST /reviews` also catches the resulting `E11000`
and returns a clean `409`, but the index itself is what makes two concurrent
submissions for the same user+destination impossible, not just unlikely. Verified in
`server/tests/review.model.test.js` and, for true concurrency, in
`server/tests/reviews.api.test.js`'s `Promise.all` duplicate-submission test.

## 6. Customer APIs

Base path `/api/v1/reviews` (`server/src/modules/reviews/review.routes.js`).

| Method & path | Auth | CSRF | Purpose |
|---|---|---|---|
| `GET /reviews/destination/:slug` | none | — | Published reviews + rating summary for one destination |
| `POST /reviews` | session | yes | Submit a new review |
| `GET /reviews/my` | session | — | The caller's own reviews, all statuses, paginated |
| `PATCH /reviews/:id` | session, owner-only | yes | Edit rating/title/body of an owned review |
| `DELETE /reviews/:id` | session, owner-only | yes | Delete an owned review |

### `GET /reviews/destination/:slug`

Query: `page` (default 1), `limit` (default 10, max 50), `sort` ∈
`newest`/`highest`/`lowest` (default `newest`). 404s if the destination doesn't exist
or isn't published.

```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": {
    "items": [
      { "id": "…", "authorName": "Jane Traveler", "rating": 5, "title": "Beautiful", "body": "Loved it.", "createdAt": "2026-06-01T00:00:00.000Z", "updatedAt": "2026-06-01T00:00:00.000Z" }
    ],
    "pagination": { "page": 1, "limit": 10, "totalItems": 1, "totalPages": 1 },
    "summary": { "average": 5, "count": 1, "distribution": { "1": 0, "2": 0, "3": 0, "4": 0, "5": 1 } }
  }
}
```

With no published reviews: `summary.average` is `null`, `summary.count` is `0`,
`distribution` is all-zero, `items` is `[]` — never a fabricated zero-star average.
Items never include a user id, email, or moderation data.

### `POST /reviews`

Body (strict Zod — unknown fields rejected, including any attempt to set `userId`,
`destinationId`, `status`, or `moderation`):

```json
{ "destinationSlug": "hunza-valley", "rating": 5, "title": "A beautiful experience", "body": "The scenery was incredible." }
```

`destinationSlug` is resolved server-side and must reference an existing, currently
published destination (404 otherwise). `userId` is always `req.user._id`. A duplicate
review for the same destination returns `409`. Response (`201`) and the `PATCH`
response below share the same customer-facing shape:

```json
{ "id": "…", "destinationId": "…", "rating": 5, "title": "…", "body": "…", "status": "pending", "rejectionReason": null, "createdAt": "…", "updatedAt": "…" }
```

### `GET /reviews/my`

Query: `page`, `limit` (max 50). Returns every status, with the destination's current
name/slug resolved live:

```json
{
  "items": [
    { "id": "…", "destination": { "name": "Hunza", "slug": "hunza" }, "rating": 2, "title": "", "body": "", "status": "rejected", "rejectionReason": "Not relevant.", "createdAt": "…", "updatedAt": "…" }
  ],
  "pagination": { "page": 1, "limit": 20, "totalItems": 1, "totalPages": 1 }
}
```

`rejectionReason` is `null` unless `status === 'rejected'` — this is the **only**
place the reason is ever returned to the customer.

### `PATCH /reviews/:id` / `DELETE /reviews/:id`

Scoped to `{ _id: req.params.id, userId: req.user._id }` at the query level — a
missing id and a foreign-owned id both return an identical `404`, never a `403`
(which would confirm the id exists). `PATCH` accepts only `rating`/`title`/`body`
(strict schema, at least one required); it always resets `status` to `pending` and
clears `moderation`.

## 7. Administrator APIs

Base path `/api/v1/admin/reviews`, mounted on the existing `adminRouter`
(`authenticate` + `authorize('admin')` already applied at the router level —
`server/src/modules/admin/admin.routes.js`).

| Method & path | Purpose |
|---|---|
| `GET /admin/reviews` | List/filter the moderation queue |
| `GET /admin/reviews/:id` | Full detail for one review |
| `PATCH /admin/reviews/:id/status` | Publish or reject |
| `DELETE /admin/reviews/:id` | Permanent delete |

### `GET /admin/reviews`

Query: `status` ∈ `pending`/`published`/`rejected`/`all` (default `pending`),
`destinationSlug` (exact match; an unknown slug returns an explicit empty page, not a
404 — it's a filter, not a resource lookup), `page`, `limit` (max 50).

```json
{
  "items": [
    {
      "id": "…", "rating": 4, "title": "…", "body": "…", "status": "pending",
      "createdAt": "…", "updatedAt": "…",
      "author": { "id": "…", "name": "Jane Traveler" },
      "destination": { "id": "…", "name": "Hunza", "slug": "hunza" },
      "moderation": null
    }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

Only explicitly selected author/destination fields are ever returned — never a
populated `User`/`Destination` document, never a password hash. `GET /admin/reviews/:id`
returns the same item shape for one review.

### `PATCH /admin/reviews/:id/status`

Strict Zod body — `moderatedByAdminId`, `moderatedAt`, `userId`, `destinationId`,
`moderation`, `createdAt`, `updatedAt` are all rejected outright if sent:

```json
{ "status": "published" }
```
```json
{ "status": "rejected", "reason": "This submission does not describe a genuine destination experience." }
```

`reason` is mandatory, trimmed, non-empty, ≤500 chars when rejecting (a
whitespace-only value becomes `''` after trimming and is caught by the same
non-empty check). Moderator identity and timestamp always come from `req.user._id`
and `new Date()` — never the request body. An invalid transition, or resubmitting the
review's current status, returns `409`.

**Important response-shape note:** this endpoint's success response is
`review.toObject()` — raw `_id`/`userId`/`destinationId`, **not** the
`{id, author, destination}` shape `GET /admin/reviews`/`GET /admin/reviews/:id` return.
The admin frontend deliberately never consumes this response body for its own
displayed state; it re-fetches `GET /admin/reviews/:id` after every successful
mutation instead (see §17).

### `DELETE /admin/reviews/:id`

Permanent. Destination, author account, and every other review are untouched. Because
the public aggregate (§15) is computed dynamically, the deleted review's contribution
disappears immediately — no counter to update.

## 8. Authentication and authorization

- Every mutation requires `authenticate` (session cookie); admin routes additionally
  require `authorize('admin')`, applied once at the router level, the same pattern
  every other admin resource uses.
- Frontend route hiding (`RequireAdmin` in `src/admin/AdminApp.jsx`) is UX only — the
  server-side checks above are the only real enforcement, verified by tests that hit
  the raw API as an unauthenticated or non-admin caller.

## 9. CSRF requirements

Every state-changing request (`POST`/`PATCH`/`DELETE`, customer and admin alike) goes
through the existing `doubleCsrfProtection` middleware and the frontend's shared
`mutateWithCsrf` helper (fresh token fetched immediately before each mutation). `GET`
requests never require it.

## 10. Validation and rate limiting

All request bodies/query strings are validated with `.strict()` Zod schemas
(`server/src/modules/reviews/review.validation.js`) — an unrecognized field is a `400`,
never silently dropped. `POST /reviews` is additionally rate-limited: 5 submissions per
account per hour (keyed on `req.user._id`) plus a broader 20/hour per-IP limiter, both
skipped under `NODE_ENV=test` and proven independently by isolated-limiter tests
(`server/tests/reviews.api.test.js`).

## 11. Customer privacy rules

- A public review item never includes the author's email, user id, or any moderation
  field.
- The rejection reason is returned **only** by the authenticated `GET /reviews/my`, to
  the review's own author, scoped by `userId` at the query level — never to another
  user, never publicly, and never duplicated into a notification.
- Review text is rendered as ordinary React text (no `dangerouslySetInnerHTML`, no
  Markdown/HTML interpretation, no auto-linkification) on every surface it appears.

## 12. Moderation rules

See §3 (lifecycle) and §7. In short: explicit transition matrix, mandatory
server-resolved moderator identity/timestamp, mandatory validated rejection reason,
`409` (not a silent no-op) for repeating the current status or an invalid transition,
and an audit entry (`review.publish`/`review.reject`/`review.delete`) for every
successful admin action — never for a failed one.

## 13. Rejection-reason visibility

| Surface | Sees the reason? |
|---|---|
| Public `GET /reviews/destination/:slug` | No — never |
| `GET /reviews/my` (the author) | Yes |
| `GET /reviews/my` (a different user) | No — not their review |
| Admin `GET /admin/reviews` / `:id` | Yes (`moderation.reason`) |
| `review.rejected` notification text | No — only directs the author to My Reviews |

## 14. Rating aggregation

Computed with a MongoDB `$group` aggregation over `{ destinationId, status: 'published' }`
only, independent of the requested page — never a stored/denormalized counter on
`Destination`. `average` is rounded to 2 decimal places; `null`/`0`/all-zero when
there are no published reviews. Pending and rejected reviews never contribute;
deleting a published review or editing it back to `pending` immediately removes its
contribution (verified live in §-E2E of `docs/IMPLEMENTATION_PROGRESS.md`'s Phase 9I
entry).

## 15. Pagination and sorting

Public listing and `GET /reviews/my` both cap `limit` at 50 server-side (a larger
value is a `400`, not silently clamped). Public sort: `newest` (`createdAt` desc,
default), `highest` (`rating` desc, then `createdAt` desc), `lowest` (`rating` asc,
then `createdAt` desc). Admin queue: newest-first only, with `status`/`destinationSlug`
filtering.

## 16. Frontend integration (customer)

Everything lives in `src/main.jsx`, following this project's existing single-file
convention (no `src/components` tree) — `StarRatingDisplay`, `StarRatingInput`
(accessible, `role="radiogroup"`/`role="radio"`, "Rate N out of 5" labels),
`RatingDistribution` (counts always rendered as text, never conveyed by bar
width/colour alone), `ReviewSummary`, `ReviewCard`, `ReviewForm` (shared create/edit),
`OwnReviewCard` (shared status/edit/delete display), `ReviewsSection` (the destination
page's whole review section, inserted into `DestinationPage` right after "Tours and
published rates"), and `MyReviewsPanel` (the Account page's "My Reviews"). API client:
`src/services/api/reviews.js`.

- **Ownership detection**: the public API exposes no `isOwner`/user id (a deliberate
  Phase 9C decision, to avoid an optional-auth refactor for one cosmetic field). The
  signed-in user's own review is found by walking `GET /reviews/my` via `client.js`'s
  existing `fetchAllPages` and matching on the returned `destination.slug` — bounded
  by the catalogue's actual size (one review per destination at most), reusing
  existing pagination-walking infrastructure rather than inventing new logic.
- **Signed-out prompt**: reuses the exact `?next=` sign-in-redirect mechanism
  `BookingInquiryForm` already used, so login returns the user to the same destination
  page.
- Editing a review is always shown as returning to `pending` immediately, never
  optimistically left "published".

## 17. Admin interface

`src/admin/pages/ReviewsPage.jsx` (`/admin/reviews`) and `ReviewDetailPage.jsx`
(`/admin/reviews/:id`), reusing the existing `DataTable`, `Pagination`, `AdminState`,
and `ConfirmDialog` components exactly as `BookingRequestsPage`/
`BookingRequestDetailPage` already do. `ReviewsPage` reads an initial `?status=` from
the URL (added in Phase 9G so the dashboard's pending-review card can link straight
into the filtered queue), falling back to its own `pending` default for anything
absent or unrecognized. Because `PATCH .../status`'s response shape differs from the
detail view's (§7), every successful publish/reject **re-fetches**
`GET /admin/reviews/:id` rather than trusting the mutation's own response body; delete
navigates back to the queue instead.

## 18. Dashboard review statistics

`GET /admin/dashboard` (`server/src/modules/admin/admin.controller.js`) returns an
additive `reviews` block:

```json
{ "reviews": { "total": 0, "pending": 0, "published": 0, "rejected": 0 } }
```

Computed with one `Review.aggregate([{ $group: { _id: '$status', count: ... } }])`
alongside the existing booking-request aggregation in the same `Promise.all` — not
four separate queries. `total` is always exactly the sum of the other three (the
schema's `status` enum has only these three values). The frontend's "Reviews" stat
card (`src/admin/pages/DashboardPage.jsx`) renders only when the API actually returned
this block, so an old/missing response shape never breaks the rest of the dashboard or
shows a fabricated zero; it links to `/admin/reviews?status=pending`.

## 19. Notification types and delivery behavior

Two types added to the existing `NOTIFICATION_TYPE_IDS` enum
(`server/src/modules/notifications/notification.model.js`) — no new model, no new
collection:

| Type | Sent when | Title | Message |
|---|---|---|---|
| `review.published` | an admin publishes a review | "Your review was published" | "Your review for {Destination} is now publicly visible." |
| `review.rejected` | an admin rejects a review | "Your review was not approved" | "Your review for {Destination} was not approved. Open My Reviews to see the reason." |

Created inside `updateReviewModerationStatus`
(`server/src/modules/reviews/review.controller.js`), after the status change is saved
and the existing audit event recorded, via the existing `createNotification()`
(`notification.service.js`) — the same call Phase 8 booking events already use.
Recipient is always `review.userId`, read from the saved document, never from the
admin's request body. The destination name is resolved server-side via a `Destination`
lookup by `destinationId` (never trusted from the client), degrading to "this
destination" if unavailable. No notification is ever created for a failed validation,
a missing review, an invalid transition, a repeat of the current status, an
unauthorized request, or a review deletion. A later legitimate reversal (`published →
rejected` or back) is a new successful event and generates its own new notification.

## 20. Notification read/unread behavior

Reused exactly as-is — no duplicate storage, no second lifecycle:
`GET /notifications` (`unreadOnly`, pagination, `unreadCount`),
`PATCH /notifications/:id/read`, `POST /notifications/read-all`
(`server/src/modules/notifications/notification.*`), every operation scoped to
`{userId: req.user._id}`.

### Frontend: the Account page "Notifications" panel

No notification UI existed anywhere in the frontend before Phase 9H — the Phase 8 API
had never been consumed. `src/services/api/notifications.js` (new adapter) and a new
"Notifications" panel on the existing Account page
(`NotificationsPanel` in `src/main.jsx`) are the smallest coherent integration: generic
by type (renders whatever `title`/`message` the server produced, for `booking.*` or
`review.*` alike, no type-specific switch), with mark-one-read, mark-all-read, an
unread count, and this page's existing loading/empty/error-with-retry conventions.

### Notification navigation (`/account#my-reviews`)

A `review.*` notification's "View in My Reviews" control is a React Router
`<Link to="/account#my-reviews">` (not a bare `<a href="#my-reviews">`, and not an
invented `link`/`url`/`actionUrl` field — the `Notification` model has none). Because a
router `<Link>` navigation changes the URL/hash without triggering the browser's own
native scroll-to-anchor behaviour, `AccountPage` itself watches `useLocation().hash`
and scrolls the `#my-reviews` panel into view once reached. Verified by an automated
test that asserts both the real pathname and hash after a click
(`src/notifications.test.jsx`); no live browser tool was available this session to
additionally confirm it visually (see `docs/IMPLEMENTATION_PROGRESS.md`'s Phase 9I
entry for the full honesty statement on browser verification).

## 21. Fail-safe notification handling

`createNotification()` catches its own errors, logs them, and returns — it never
throws. The moderation `PATCH` call-site therefore needs no extra try/catch of its own
to guarantee this. Proven by `server/tests/admin.reviews.test.js`'s
notification-service-failure test: `Notification.create` is mocked to reject, and the
test asserts the `PATCH` still returns `200` with the updated status, the `Review`
document is genuinely updated in the database, the `review.publish` audit entry still
exists, and the failure was still logged via `console.error`.

## 22. Testing strategy

- **Model**: `server/tests/review.model.test.js` — field validation, the real
  unique-index-backed duplicate guard, moderation-metadata rules.
- **Destination deletion guard**: `server/tests/admin.destinations.test.js`'s "review
  reference protection" block.
- **Customer API**: `server/tests/reviews.api.test.js` — auth/CSRF, submission
  validation and field-injection rejection, public listing/aggregation/sorting/
  pagination, `/reviews/my`, ownership on edit/delete, aggregation accuracy after
  mutations, rate limiting.
- **Admin API**: `server/tests/admin.reviews.test.js` — authorization, list/detail,
  publish/reject validation and transitions, audit logging, deletion, the
  "moderation notifications" block (recipient isolation, every no-notification case,
  both reversal directions, the fail-safe failure test), and a "customer API
  regression after admin moderation" block proving the two APIs stay consistent with
  each other.
- **Dashboard**: `server/tests/admin.dashboard.test.js`'s "reviews" block — all-zero,
  multi-status, total-consistency, transition/deletion updates, existing-field
  preservation, privacy.
- **Frontend**: `src/services/api/reviews.test.js`, `src/reviews.test.jsx`
  (destination-page section + Account "My Reviews"),
  `src/services/api/adminReviews.test.js` (review functions added to the shared
  `src/services/api/admin.js`), `src/admin/pages/ReviewsPage.test.jsx`,
  `ReviewDetailPage.test.jsx`, `src/admin/pages/DashboardPage.test.jsx`,
  `src/services/api/notifications.test.js`, `src/notifications.test.jsx`.
- **Real MongoDB end-to-end verification**: performed in Phase 9I against the local
  Docker-backed dev database — full lifecycle (submit → publish → edit-back-to-pending
  → reject → republish → delete), cross-user isolation, destination-deletion
  protection, dashboard counts at each checkpoint, and notification/audit-record
  content — with all temporary test data removed and verified clean afterward. See
  `docs/IMPLEMENTATION_PROGRESS.md`'s Phase 9I entry for the full record.

## 23. Known limitations

- The notification "View in My Reviews" link is reachable only from the Account
  page's own Notifications panel today — there is no site-wide notification bell/
  center. This was Phase 9H's deliberate scope ("prefer a lightweight panel within the
  existing Account page"); the `/account#my-reviews` link and the scroll-to-anchor fix
  (§20) make it correct wherever it is eventually surfaced, including from outside the
  Account page, but no such global entry point exists yet.
- No live browser visual verification was performed in any Phase 9 milestone (9E,
  9F, 9H, 9I) — no interactive browser tool was available in any of those sessions.
  All frontend verification is automated-test- and build-based.
- A simulated *live* notification-service outage (as opposed to the automated,
  mock-based test in §21) was not attempted against the running dev server in Phase
  9I, to avoid any risk to the shared local database process; the automated test is
  the evidence for this requirement.

## 24. Explicitly deferred features

Package reviews, story comments, helpful votes, review reporting, verified-visit
badges, review emails, dashboard review trend charts, and any AI/LLM-assisted
moderation remain out of scope and were not implemented at any point in Phase 9.
