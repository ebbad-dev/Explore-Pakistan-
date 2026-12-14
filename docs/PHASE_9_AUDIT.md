# Phase 9 Audit — Reviews & Community Features (Audit Only)

**Status: audit and planning only. No application code, configuration, dependency, or
database change was made while producing this document. This file is the only
repository modification made for Phase 9A.**

---

## 1. Executive summary

**Verified fact**: Explore Pakistan has **no review, rating, comment, or community
feature of any kind** today — not fully implemented, not partially implemented, not
even a UI placeholder or static mock. A repository-wide search for `review`, `rating`,
`star`, `testimonial`, `comment`, `helpful`, `feedback`, `report`/`abuse` turned up only
unrelated matches: the booking-inquiry workflow's "an administrator will **review**
your request" language, the booking status `under_review`, a generic "Website
feedback" option in the existing Contact form's topic dropdown, and a line of marketing
copy on the About page stating "We don't sell tours, invent ratings, or claim live
conditions we can't see." None of these are review functionality; the last is, if
anything, an explicit existing promise *against* fabricating ratings — directly
relevant to how honestly Phase 9 must be built.

**Recommendation**: build a single, coherent **destination review** feature
(star rating 1–5 + optional title/body text), with a minimal admin moderation layer
reusing every existing admin/audit/notification pattern, and explicitly **defer**
package reviews, story comments, helpful votes, and report-abuse to a later iteration
(or never, if usage doesn't justify them) — see §7 for the full reasoning.

**Most important constraint found during this audit**: the existing `BookingRequest`
model's `confirmed` status does **not** prove a customer completed a trip (`docs/
BOOKING_REQUESTS.md` is explicit that this is a *genuine operator confirmation*, not a
reservation, let alone a completed journey, and Phase 8's own design never attempted to
track trip completion). **Explore Pakistan currently has no mechanism to verify that
any user actually visited any destination.** Any "verified visit" or "verified
traveler" badge would be fabricated. This audit recommends an honest alternative (§7).

---

## 2. Verified repository and Git baseline

Checked before any inspection, as instructed:

```
$ git status --short
(empty — clean working tree)

$ git log --oneline -3
6790f83 Phase 8 milestone K: final documentation and regression pass
e364bc8 Phase 8 milestone J: audit logging, security and data-reference protection
ae3f878 Phase 8 milestone I: admin dashboard and booking-management interface

$ git branch --show-current
master
```

This **matches** the Phase 8 completion report's claimed baseline (HEAD at `6790f83`,
clean tree, on `master`). No discrepancy found between the prompt's stated context and
the actual repository at the start of this audit.

**Documentation files actually present** (verified by listing `docs/`, not assumed):
`PROJECT_AUDIT.md`, `IMPLEMENTATION_PROGRESS.md`, `DATABASE_SCHEMA.md`,
`API_DOCUMENTATION.md`, `SECURITY.md`, `AUTHENTICATION.md`, `ADMIN_DASHBOARD.md`,
`DEPLOYMENT.md`, `BOOKING_REQUESTS.md`, `NOTIFICATIONS.md`, `TRIPS_AND_FAVORITES.md`,
`PHASE_6_AUDIT.md`, `PHASE_7_AUDIT.md`, `PHASE_8_AUDIT.md`. All listed in the brief's
§3 reading list exist. No discrepancy found there either.

---

## 3. Existing review/community functionality inventory

| Searched term | Hits found | Classification |
|---|---|---|
| `review` (frontend) | Booking-inquiry "review your request" copy (`src/main.jsx`), admin `BookingRequestDetailPage`/`BookingRequestsPage` status labels (`under_review`), a code-review dev-note comment, "review and send" copy on the Contact page's WhatsApp/email helper | **5. Not implemented** (none are a review feature) |
| `review` (backend) | `bookingCountsByStatus.under_review` (`admin.controller.js`), "We'll review it and update the status" in the booking-confirmation email template | **5. Not implemented** |
| `rating` / `star` | Zero matches anywhere in `src/` or `server/src/`, including `src/data/*.js` | **5. Not implemented** |
| `testimonial` | Zero matches | **5. Not implemented** |
| `comment` | Zero matches outside of JS/JSX language comments (`//`) | **5. Not implemented** |
| `helpful` / vote reactions | Zero matches | **5. Not implemented** |
| `report` / abuse reporting | Zero matches related to content moderation (only unrelated uses like admin "report" in a different sense do not exist either — no hits at all) | **5. Not implemented** |
| `feedback` | One generic Contact-form topic option, `"Website feedback"` — a dropdown value that routes to the existing WhatsApp/email contact flow, not a stored record | **5. Not implemented** (not a community feature; a contact-form category) |
| Destination/Package/Story Mongoose models | No `rating`, `reviewCount`, `averageRating`, `comment`, or similar field on any of `Destination`, `Package`, or `Story` (`server/src/modules/{destinations,packages,stories}/*.model.js`) | **5. Not implemented** |
| Admin modules (`server/src/modules/`) | `admin/`, `auth/`, `booking-requests/`, `destinations/`, `favorites/`, `health/`, `notifications/`, `packages/`, `stories/`, `trips/`, `users/` — no `reviews/` module exists | **5. Not implemented** |

**No feature in this repository should be mistaken for a review system.** In
particular, confirmed explicitly per the brief's warning:

- The static destination `tagline`/`description`/`highlights` fields
  (`src/data/destinations.js`, mirrored in `Destination.model.js`) are **editorial
  copy written by the site**, not user testimonials or reviews.
- `Favorite` (Phase 6) records that a user bookmarked a destination — it carries no
  rating, no text, and is not displayed to other users. It is not a review.
- `Package.priceBasis`/`priceQualifier`/`availabilityStatus` are **operator-sourced
  pricing metadata**, not a customer satisfaction rating.
- `BookingRequest.statusHistory` is an internal workflow log between one customer and
  the admin team — never shown to other users, and not a public review.

---

## 4. Relevant frontend source-file findings

| File | Relevant to Phase 9 because | Finding |
|---|---|---|
| `src/main.jsx` (`DestinationPage`, ~L2171–2325) | Primary review-display target | No review section exists. Has a clear `detail-main` column with ordered `<section>` blocks (Overview → Gallery → Highlights → Culture/Food → Before you go → "Tours and published rates"), followed by a `detail-side` aside and then Stories/Related sections outside the two-column grid. A new "Reviews" `<section>` fits naturally after "Tours and published rates," inside `detail-main`, without touching any existing section. |
| `src/main.jsx` (`PackageCard`/`PackageDetails`, ~L1318–1495) | Secondary review-display target if package reviews are later added | Already extended once in Phase 8 to host `BookingInquiryForm` inside the existing "Price details" side-modal (`PackageDetails`). The same modal could structurally hold a package-review section later, but see §7 for why this audit does not recommend doing so now. |
| `src/main.jsx` (`AppProvider`, ~L356–810) | Any review feature needing to know "am I signed in" / "is this mine" | `profile` (the object every page reads via `useApp()`) has **no `id`/`_id` field** — only `name`, `email`, `role`, `membership`, `joinedAt`, `emailVerified`, `signedIn`. A frontend-side "is this my review" comparison has nothing to compare a review's `userId` against today. **Recommendation (§9)**: have the backend compute and return an `isOwner` boolean per review item, rather than adding an `id` field to `profile` or doing client-side identity comparison. |
| `src/services/api/*.js` | The adapter pattern a new `reviews.js` must follow | `bookingRequests.js` (Phase 8) is the most recent and most directly analogous adapter: plain functions wrapping `apiFetch`/`mutateWithCsrf`, no class, no store — confirmed as the pattern to replicate. |
| `src/admin/pages/*.jsx`, `src/admin/components/*.jsx` | The admin-side UI a moderation queue would reuse | `DataTable.jsx`, `Pagination.jsx`, `AdminState.jsx`, `ConfirmDialog.jsx`, `FormFields.jsx`, `StatusBadge.jsx` are generic, already reused across Destinations/Packages/Stories/Users/BookingRequests admin pages. No new table/pagination/dialog primitive would be needed. |
| `src/data/destinations.js`, `src/data/packages.js` | Confirms no mock review data exists in the static fixtures either | Checked directly — no `rating`, `reviews`, or `testimonials` array anywhere in either file. |

No frontend test file (`*.test.jsx`/`*.test.js`) references reviews, ratings, or
comments. Confirmed by the same repository-wide search in §3.

---

## 5. Relevant backend source-file findings

| File | Relevant to Phase 9 because | Finding |
|---|---|---|
| `server/src/app.js` | Where a new `reviewRouter` would mount | Every existing module is mounted the same way: `app.use('/api/v1/<name>', <name>Router)`, after the global `express.json()`/session/CSRF middleware and the general 300-req/15-min rate limiter. A `reviewRouter` would follow this exactly. |
| `server/src/middleware/{auth,csrf,validate}.js` | The security primitives Phase 9 must reuse, not reinvent | `authenticate` (session → `req.user`, rejects a suspended account), `authorize('admin')`, `doubleCsrfProtection`, and `validate(schema, part)` (Zod `safeParse`, replaces `req[part]` with the coerced result) are all generic and already used identically across every module from Phase 5 onward. No change needed to use them for reviews. |
| `server/src/modules/auth/auth.routes.js` (L17–53) | The rate-limiting pattern to reuse for review submission | A dedicated `rateLimit({...})` instance per sensitive route, `skip: () => env.nodeEnv === 'test'` (so the test suite isn't throttled by sharing one Express app's limiter store), with its own dedicated rate-limit test. Directly reusable for a "max N reviews per IP per window" control. |
| `server/src/modules/admin/auditLog.model.js` / `.service.js` | The moderation-logging mechanism | `recordAuditLog(req, {action, resourceType, resourceId, summary, metadata})` — write-and-move-on (catches and logs its own failure, never fails the real request). Generic `resourceType` (already `'Destination'`/`'Package'`/`'Story'`/`'User'`/`'Image'`/`'BookingRequest'`) — adding `'Review'` requires no code change, just a new value. |
| `server/src/modules/notifications/notification.model.js` / `.service.js` | The notification mechanism, if any review event warrants one | `createNotification()` is equally generic and write-and-move-on. `NOTIFICATION_TYPE_IDS` is a closed enum that would need new values (e.g. `review.moderated`) if used. |
| `server/src/modules/destinations/destination.controller.js` (`deleteDestination`, L129–144) | The reference-count deletion guard Phase 9 must extend | Checks `Trip.countDocuments(...)` and `Favorite.countDocuments(...)` before allowing a hard delete, refusing with `409` if either is non-zero. A `Review` reference would need the same treatment (see §6). |
| `server/src/modules/packages/package.controller.js` (`deletePackage`) | Same pattern, for packages | Already checks `Trip` (by slug) and `BookingRequest` (by ObjectId, added in Phase 8) reference counts. A package-review feature (not currently recommended, §7) would need the same addition if ever built. |
| `server/src/modules/favorites/favorite.model.js` | The closest existing precedent for "one record per user per target" | `{userId, destinationId}` unique compound index — the exact mechanism a "one review per user per destination" constraint should copy. |
| `server/src/modules/booking-requests/bookingRequest.*.js` | The most recently-built module, and the best template for a new one | Demonstrates every pattern Phase 9 should reuse: `.strict()` Zod schemas, an explicit admin field allowlist (never `$set: req.body`), a server-resolved target reference (package *slug* in the body, resolved to the real document server-side — directly analogous to how a review's destination slug should be resolved), uniform `404` for cross-user access, `.select('-adminNotes')`-style field exclusion for a private/public split. |
| `server/src/services/email/templates.js` | Confirms no sanitization library is used for any stored free text | A hand-written `escapeHtml()` helper is used only when building the plain-text email templates — not a general-purpose sanitizer. No `sanitize-html`/`DOMPurify`/`xss` package exists in `server/package.json` or the frontend's `package.json`. Relevant because a review body is free text from an untrusted user. |

No backend test file references reviews, ratings, or comments — confirmed by the same
search.

---

## 6. Current MongoDB model and relationship analysis

Verified fields (not assumed) on the models a review system would need to relate to:

- **`User`** (`server/src/modules/users/user.model.js`): `name`, `email` (unique,
  lowercased), `passwordHash` (`select: false`), `role` (`'traveler'`\|`'admin'`),
  `accountStatus` (`'active'`\|`'suspended'`), `emailVerified`, `profile` subdocument.
  No existing "contribution count" or community-profile field.
- **`Destination`** (`destination.model.js`): `slug` (unique), `name`, `region`,
  `isPublished`, plus taxonomy/content fields. **No rating-related field.**
- **`Package`** (`package.model.js`): `slug` (unique), `isPublished`,
  `availabilityStatus`, `bookingMode` (locked to `'inquiry-only'`). **No
  rating-related field.**
- **`Favorite`** (`favorite.model.js`): unique compound index `{userId,
  destinationId}` — proves one-per-user-per-target is already an established,
  working pattern in this codebase.
- **`BookingRequest`** (`bookingRequest.model.js`): the only model today that
  references a `User` and a target (`Package`) together with a real workflow and a
  public/private data split (`statusHistory` vs. `adminNotes`) — structurally the
  closest existing precedent to a moderated review.
- **`AuditLog`**: generic `resourceType` string field, not an enum tied to specific
  model names at the schema level (confirmed: `resourceType: { type: String,
  required: true }`, no `enum`) — adding `'Review'` as a value requires zero schema
  change.

### Is a dedicated `Review` model appropriate?

**Recommendation: yes**, a single new `server/src/modules/reviews/review.model.js`
collection, scoped to destinations only (see §7 for why). A review is conceptually
closer to `BookingRequest` than to a subdocument of `Destination`: it has its own
lifecycle (submitted → published/rejected), a different owner (the reviewer) than its
target (the destination), and an unbounded, independently-paginated collection —
embedding it as a `Destination.reviews[]` array would violate MongoDB's general
warning against unbounded embedded arrays and would make the existing `Destination`
document (already fetched whole on every public destination-detail request) grow
without bound.

### Proposed fields (design possibilities, not a final schema — no code written)

| Field | Type | Reasoning |
|---|---|---|
| `userId` | ObjectId ref `User`, required | Ownership — never trusted from the request body, always `req.user._id`, mirroring every other module. |
| `destinationId` | ObjectId ref `Destination`, required | The live reference, used for the deletion guard and for `{userId, destinationId}` uniqueness. |
| `destinationSlug` | String, required | Denormalized exactly like `Favorite.destinationSlug` — avoids an extra lookup just to report which destination a review is for. |
| `rating` | Number, required, `min: 1, max: 5`, integer | A simple 1–5 star scale — the smallest useful rating representation; half-stars or multi-dimension ratings (service/value/etc.) are not justified by anything in this product today. |
| `title` | String, optional, max ~120 | Short, optional — most review UIs make this optional, and nothing here needs to force one. |
| `body` | String, optional, max ~2000 | Optional text; a rating alone should be a valid, completable review (keeps the submission form lightweight). |
| `status` | String enum (`'pending'`\|`'published'`\|`'rejected'`), default `'pending'` | See §8 — a lightweight 3-state moderation workflow, not a multi-level one. |
| `moderation` | subdocument: `{ reason: String, moderatedByAdminId: ObjectId ref User, moderatedAt: Date }` or `null` | Mirrors `BookingRequest.confirmation`'s "only set when an admin genuinely acts" pattern. |
| `createdAt`/`updatedAt` | Date (`timestamps: true`) | |

**Explicitly not recommended without further justification**: a stored
`helpfulCount`/helpful-vote sub-collection, a `reportCount`/report sub-collection, or
any "verified visit" boolean — see §7 and §8.

### Indexes, constraints, and referential consistency

- **Uniqueness**: a compound unique index `{userId: 1, destinationId: 1}` — directly
  copying `Favorite`'s proven pattern — enforced at the database level, with the
  controller also catching the `E11000` race the same way `Favorite`'s
  `addFavorite` already does (per `docs/TRIPS_AND_FAVORITES.md`'s documented
  concurrency test). **One review per user per destination**, not editable into a
  second one — a user edits their existing review rather than creating a new one.
- **Target existence and publication**: a review may only be created against a
  destination that currently exists and `isPublished: true` — resolved server-side
  from a slug in the request body (never trusting a client-supplied
  `destinationId`/ownership/rating-average/status field), exactly the
  `BookingRequest`-style pattern in §5.
- **Referential consistency on deletion**: `deleteDestination`
  (`destination.controller.js`) must be extended to also check
  `Review.countDocuments({destinationId: destination._id})` alongside its existing
  `Trip`/`Favorite` checks, and refuse the hard delete (`409`) if any review
  references it — the exact same "prefer unpublishing" philosophy Phase 7/8 already
  established for every other reference type. This audit found no existing code that
  does this (because no `Review` model exists yet) — it is a **recommendation**, not
  a verified-complete item.
- **Aggregate rating**: **recommend computing dynamically**, not maintaining a
  denormalized counter/average on `Destination`. Reasoning: review volume per
  destination will be low (this is a curated travel-guide site, not a
  high-traffic marketplace), so a `Review.aggregate([{$match:
  {destinationId, status:'published'}}, {$group: {_id:null, avg:{$avg:'$rating'},
  count:{$sum:1}}}])` run on each destination-detail page load is cheap and always
  correct — no risk of a counter drifting out of sync the way Phase 7's audit
  explicitly reasoned about destination/package/story counts ("nothing is hardcoded").
  A denormalized `Destination.averageRating`/`reviewCount` could be added later purely
  as a read-optimization if real traffic ever justified it, but doing so now would
  be unnecessary denormalization with no demonstrated need — directly against brief
  rule 13.
- **Pagination/sorting**: the existing `{page, limit, totalPages}` envelope used by
  every other list endpoint (`listPackages`, `listAdminDestinations`, etc.), default
  sort `createdAt: -1` (newest first), with `rating` and `helpful` (if ever added) as
  optional alternate sorts.
- **Handling of non-published reviews**: exactly like `Story`/`Destination`/`Package`
  publication — the public destination-detail endpoint only ever queries
  `{destinationId, status: 'published'}`; a `pending`/`rejected` review is only ever
  visible to its own author (their own "my reviews" view, if built) and to an admin.

---

## 7. Recommended Phase 9 feature scope

### Review-target recommendation: **destinations only**

| Target | User value | Verdict |
|---|---|---|
| **A. Destination reviews** | High — this is a travel-guide site; "what was Hunza actually like" is exactly the kind of social proof the existing editorial `tagline`/`highlights` content can't provide. Every destination already has a stable, well-established public detail page (`DestinationPage`) to attach reviews to. | **Recommended for Phase 9.** |
| **B. Tour package reviews** | Real, but secondary — packages are third-party operator listings Explore Pakistan doesn't fulfill (Phase 8's whole premise is "we don't control the supplier relationship"). A package review risks reading as a review *of the operator*, which raises a defamation/accuracy exposure this audit is not positioned to resolve, and packages already have the brief's flagged "verified visit" trap sitting directly on top of them (a `confirmed` `BookingRequest` still doesn't prove the trip happened). **Also**: a package can reference multiple destinations and vice versa, so a destination review already captures most of the same user intent ("was this place worth it") without the operator-attribution risk. | **Deferred.** Revisit only if real user demand for package-specific feedback appears, and only with a clear editorial/legal stance on operator-attached reviews. |
| **C. Story/article comments** | Low for this product today — stories (Phase 7) are **editorial content** (`docs/PHASE_7_AUDIT.md`'s audit explicitly confirmed "no author/journal concept," written by the site, not a UGC venue), and a comment thread is a different, heavier moderation surface (free-ranging discussion vs. a single bounded rating+text) with less direct product payoff than destination reviews. | **Deferred / out of scope.** |
| **D. Helpful votes / reports / broader community** | Only worth adding once there's an actual volume of reviews to need triage help on, and once a single admin reviewing a small moderation queue by hand is no longer sufficient. Today, with zero reviews in production, a report-abuse pipeline and a helpful-vote tally would be two more collections, two more sets of abuse vectors (manipulated votes, false-flag reports), and two more admin UI surfaces — for a problem that doesn't exist yet. | **Deferred** (§14's milestone 9F exists specifically so this can be added later *if* approved, without being bundled into the MVP). |

### "Verified visit" — explicit finding

**No mechanism in this codebase can currently prove a user visited a destination.**
`BookingRequest.status === 'confirmed'` means an administrator recorded that the
*operator* confirmed availability for a *future* booking inquiry — it says nothing
about whether the trip ever happened, when, or whether the traveler who submitted the
inquiry is the same person leaving a review weeks or months later. There is no
check-in, ticket, GPS, or photo-verification mechanism anywhere in the repository.

**Recommendation**: do not display any "Verified traveler"/"Verified visit" badge in
Phase 9. If a reviewer's account has ever submitted a `BookingRequest` referencing
the same destination (directly, or via one of the package's `destinationSlugs`), an
honest, modestly-worded label such as **"Has submitted a booking inquiry for this
destination"** could be shown instead — still not proof of travel, but at least an
accurate description of what's actually known, rather than an implied claim this
system cannot back up. This is explicitly a **recommendation**, not something this
audit treats as settled; it should be confirmed with the product owner before
building it, and could just as reasonably be left out of Phase 9 entirely.

### Minimal coherent Phase 9 scope (recommended)

1. Authenticated travelers can submit **one** rating (1–5) + optional title/body per
   destination.
2. A review starts `pending` and becomes visible on the public destination page only
   once an admin marks it `published` (see §8 for why a lightweight gate, not
   auto-publish, is recommended).
3. The author can edit or delete their own review at any time (edited content
   returns to `pending` for re-moderation — see §8).
4. The destination page shows a real, dynamically-computed average rating and count,
   and a paginated list of published reviews.
5. Admins get a moderation queue (`pending` reviews) with approve/reject, reusing the
   existing admin layout/components and `AuditLog`.
6. No helpful votes, no reports, no package/story targets, no "verified" badge, in
   this phase.

---

## 8. Proposed database schema

(Design possibilities per §6 — restated here for the deliverable's required section
numbering; no schema file has been created.)

```
reviews
  _id
  userId            ObjectId -> users         (required)
  destinationId     ObjectId -> destinations  (required)
  destinationSlug   String                    (required, denormalized)
  rating            Number   1–5 integer      (required)
  title             String   max ~120         (optional)
  body              String   max ~2000        (optional)
  status            enum: pending | published | rejected   (default pending)
  moderation        { reason, moderatedByAdminId, moderatedAt } | null
  createdAt / updatedAt
```

Indexes: unique compound `{userId, destinationId}`; `{destinationId, status,
createdAt}` (the public list query); `{status, createdAt}` (the admin moderation
queue).

---

## 9. Proposed APIs and authorization rules

Following the exact conventions in §5 — `.strict()` Zod bodies, `validate()`
middleware, `authenticate`/`authorize('admin')`, `doubleCsrfProtection` on every
mutation, uniform `404` for cross-user access, an explicit admin field allowlist.

### Public / customer (`/api/v1/reviews`, new router, mounted in `app.js`)

| Method | Route | Auth | Body / Query | Notes |
|---|---|---|---|---|
| GET | `/reviews/destination/:slug` | none | `page`, `limit`, `sort` (`newest`\|`highest`\|`lowest`) | Only `status: 'published'`. Returns `{ items, pagination, summary: { average, count, distribution: {1:n,...,5:n} } }` — `summary` computed via the same aggregation on every call (§6). |
| POST | `/reviews` | session required | `{ destinationSlug, rating, title?, body? }`, `.strict()` | Resolves the destination server-side from the slug; `404` if not found/not published. `409` if the user already has a review for this destination (point them to edit instead). Rate-limited (a dedicated `rateLimit` instance, mirroring `authLimiter`). Sets `status: 'pending'`. |
| GET | `/reviews/my` | session required | `page`, `limit` | The current user's own reviews, any status — so they can see a `pending`/`rejected` one that isn't public yet. |
| PATCH | `/reviews/:id` | session required | `{ rating?, title?, body? }`, `.strict()` | Owner-only (`404` for anyone else's, never `403`). Sets `status` back to `'pending'` and clears `moderation` — an edited review is re-moderated, it does not stay published with unreviewed new content. |
| DELETE | `/reviews/:id` | session required | — | Owner-only, same `404` pattern. Hard delete is fine here (unlike `Destination`/`Package`/`BookingRequest`) — nothing else references a `Review`. |

### Admin (`/api/v1/admin/reviews`, added to the existing `adminRouter`)

| Method | Route | CSRF | Body | Notes |
|---|---|---|---|---|
| GET | `/admin/reviews` | — | `status`, `destinationSlug`, `page`, `limit` | Defaults to `status=pending` for the moderation queue, but any status filterable (so an admin can also review already-published or rejected ones). |
| GET | `/admin/reviews/:id` | — | — | Full detail, including moderation history. |
| PATCH | `/admin/reviews/:id/status` | required | `{ status: 'published'|'rejected', reason? }` | `reason` required when rejecting (customer never sees it today — see §12's open question about whether to notify). Logs `review.publish`/`review.reject` via `recordAuditLog`, mirroring `destination.publish`/`destination.unpublish`'s distinct-action convention from Phase 7. |
| DELETE | `/admin/reviews/:id` | required | — | For clearly abusive content an admin wants gone entirely, not just rejected (kept hidden either way, but a hard delete removes it from the author's own "my reviews" list too). |

### Validation rules (Zod, `.strict()`)

- `rating`: `z.coerce.number().int().min(1).max(5)`.
- `title`: `z.string().trim().max(120).optional()`.
- `body`: `z.string().trim().max(2000).optional()`.
- `destinationSlug`: `z.string().trim().min(1).max(160)` (never `destinationId`,
  never any price/rating-average/publication field — mirrors `createBookingRequestSchema`'s
  `packageSlug`-only package reference exactly).
- Admin status update: `z.object({ status: z.enum(['published','rejected']), reason:
  z.string().trim().max(500).optional() }).strict()`.

### Security and abuse-risk analysis

| Risk | Mitigation |
|---|---|
| Anonymous submission | `authenticate` required on every mutating route — no guest review endpoint, mirroring Phase 8's "no guest booking" decision exactly. |
| Duplicate reviews | Database-level unique index `{userId, destinationId}` + `E11000` caught and reported as `409`, same as `Favorite`'s proven concurrency-safe pattern. |
| Cross-user edit/delete | Every `PATCH`/`DELETE` scoped to `{_id, userId: req.user._id}`; `404`, never `403`, for someone else's review — the exact `Trip`/`BookingRequest` precedent. |
| Unauthorized moderation | `authorize('admin')` on every `/admin/reviews*` route; frontend hiding the moderation UI is cosmetic only, never the real boundary (per every prior phase's stated policy). |
| Spam / automated submission | A dedicated per-route rate limiter (`rateLimit({windowMs: 60*60*1000, limit: ~5, skip: () => env.nodeEnv==='test'})`), mirroring `auth.routes.js`'s `emailLimiterOptions` pattern. |
| HTML/script injection, stored XSS | React never renders review text via `dangerouslySetInnerHTML` anywhere in this codebase (verified, §5) — as long as the review body is rendered as a plain text node (the same convention every other free-text field, e.g. `BookingRequest.additionalRequirements`, already uses), a `<script>` stored in `body` is inert. No new sanitization library is required *for this reason alone*; `title`/`body` length caps are enforced by the Zod schema regardless. |
| Malicious URLs in review text | Not auto-linkified anywhere in this codebase's existing free-text rendering — a URL pasted into a review body renders as plain text, not a clickable link, unless a future change explicitly adds link-detection (not recommended without a link-safety review first). |
| Profanity / abusive content | No automated filter exists or is installed. **Recommendation**: rely on the moderation queue (§12) for this in Phase 9 rather than introducing a profanity-filter dependency without a demonstrated need (brief rule 13) — revisit if moderation volume becomes unmanageable. |
| Fake ratings / rating manipulation | The one-review-per-user-per-destination unique index is the primary defense; there is no mechanism to prevent one real account from submitting one genuine but dishonest review, which is true of essentially every review system and not a gap specific to this design. |
| Manipulated helpful votes | N/A — helpful votes are out of scope for this phase (§7). |
| Excessive report submissions | N/A — reporting is out of scope for this phase (§7). |
| Information leakage via error responses | Follows the existing convention: a validation failure returns `{path, message}` pairs (never raw Mongo error text), and a cross-user `404` never distinguishes "doesn't exist" from "not yours," exactly like every other resource in this codebase. |

---

## 10. Moderation and abuse-prevention design

A **three-state** workflow (`pending` → `published`/`rejected`), not a multi-level
one — the brief explicitly cautions against over-building this, and nothing about
this product's expected review volume justifies more states (no "flagged for second
review," no "escalated," no multi-admin sign-off).

- **Moderation queue**: `GET /admin/reviews?status=pending`, rendered with the
  existing `DataTable`/`Pagination`/`AdminState` components — the same primitives
  `BookingRequestsPage.jsx` already uses, so no new admin list/table component is
  needed.
- **Approve/reject**: `PATCH /admin/reviews/:id/status`, exactly one action each,
  logged via `recordAuditLog` with a distinct action per outcome
  (`review.publish`/`review.reject`), mirroring `destination.publish`/
  `destination.unpublish`'s established "distinct action per semantically different
  change" convention from Phase 7.
- **`AuditLog` reuse**: fully reusable with zero schema change — `resourceType` is an
  unconstrained string field already (§5), so `'Review'` is just a new value, not a
  new capability.
- **User-suspension interaction**: `authenticate` already rejects a suspended
  account's *session* entirely (Phase 5) — a suspended user cannot submit, edit, or
  view their own pending reviews either, the same blanket effect suspension already
  has on every other authenticated action. No Phase-9-specific suspension logic is
  needed; this is inherited for free.
- **Dashboard statistics**: `GET /admin/dashboard` could gain a `reviews: {total,
  pending, published, rejected}` block, following the exact pattern Phase 8 added for
  `bookingRequests` (a single `$group` aggregation, §6's dynamic-computation
  reasoning applies here too) — **recommended but not required** for a minimal
  Phase 9; the moderation queue itself doesn't need the dashboard card to function.

---

## 11. Proposed frontend integration

- **Insertion point**: a new `<section aria-labelledby="reviews-title">` inside
  `DestinationPage`'s existing `detail-main` column, placed after "Tours and published
  rates" and before the Stories/Related sections that already sit outside the
  two-column grid (§4). No existing section, gallery, map, planner, favourites, or
  booking-inquiry UI is touched.
- **Rating summary**: average (e.g. "4.3 out of 5 · 12 reviews") and a simple 1–5
  distribution bar, both from the `summary` object `GET /reviews/destination/:slug`
  already returns (§9) — no separate summary endpoint needed.
- **Review list**: paginated (reuse the public site's existing pagination
  conventions — `ExplorePage`/`PackagesPage`'s list patterns, not the admin
  `Pagination.jsx`, which is admin-area-only) or a simple "Load more" button,
  whichever matches the surrounding page's existing feel better at build time.
- **Submission form**: a star-rating input + optional title/body, shown inline in the
  new section. Signed-out: a "Sign in to leave a review" prompt — directly reusable
  is the exact `?next=` redirect-after-login mechanism Phase 8's
  `BookingInquiryForm` already established (`/account?next=destinations%2F<slug>`),
  with `DestinationPage` reading a matching return param the same way `PackageCard`
  learned to read `?inquire=` in Phase 8.
- **Edit/delete controls**: shown only on the signed-in user's own review. Per §4,
  this should be driven by a server-computed `isOwner` boolean on each review item
  (the server already knows `req.user?._id`; comparing it to `review.userId` costs
  nothing extra per item), not by adding an `id` field to the frontend's `profile`
  object or doing any client-side identity comparison.
- **Pending/rejected visibility**: a `pending` or `rejected` review must never appear
  in the public list (enforced server-side by the `status: 'published'` filter, §9) —
  the frontend only needs a small "Your review is awaiting approval" /"was not
  approved" affordance on the user's *own* "my reviews" view, if that view is built.
- **Loading/empty/error states**: reuse the existing public-site `EmptyState`
  component (`src/main.jsx`, already used for the "My Travel Inquiries" panel in
  Phase 8) rather than inventing a new one.
- **New frontend file**: `src/services/api/reviews.js`, following `bookingRequests.js`'s
  exact shape (plain exported functions over `apiFetch`/`mutateWithCsrf`).
- **Accessibility**: the star-rating control needs a real accessible name per star
  (e.g. "Rate 4 out of 5") and the summary/distribution needs to be readable by a
  screen reader as text, not purely as visual bars — consistent with this codebase's
  existing care around `aria-label`/`aria-labelledby` seen throughout `DestinationPage`.
- **Mobile responsiveness**: the new section inherits `detail-main`'s existing
  responsive column behavior for free, since it's just another `<section>` inside
  the same column — no new breakpoint work should be needed.

---

## 12. Notification and audit-log integration

- **Audit log**: as in §10 — `review.publish`/`review.reject` (admin actions) via
  the existing `recordAuditLog`. No code change to the service itself.
- **Notifications — recommendation: moderation outcome only, and only if approved.**
  A customer could plausibly want to know their review was approved or rejected
  (directly analogous to Phase 8's `booking.declined`/`booking.confirmed`
  notifications). **Not recommended**: a notification for every helpful vote (out of
  scope anyway, §7) or for the review simply being submitted (the submitter already
  sees it immediately in their own "my reviews" view — unlike a booking inquiry,
  there's no multi-day wait where a "we got it" receipt adds value).
- **Email**: **not recommended** for Phase 9. Phase 8's two email templates
  (`sendBookingConfirmationEmail`/`sendBookingStatusEmail`) are booking-shaped
  (`packageTitle`, `bookingId`); reusing them for a review-moderation outcome would
  require writing a new template, which is a bigger step than the brief's "only
  where justified" framing supports for a first review-moderation pass. A new
  `Notification` type (e.g. `review.published`/`review.rejected`) without an email
  is the smaller, sufficient step if moderation notifications are wanted at all.
- **Explicitly out of scope**: this audit found no indication that Phase 9 should
  touch `BOOKING_STATUS_TRANSITIONS`, the package-snapshot logic, or any existing
  email template's wording — none of §9's proposed endpoints or §10's moderation
  design reads from or writes to any `BookingRequest`/`Notification` code path
  Phase 8 built. Verified by inspection of every file Phase 9 would touch.

---

## 13. Test and verification strategy

### Backend (automatable — `mongodb-memory-server`, matching every existing `server/tests/*.test.js`)

- **Model** (`review.model.test.js`): defaults, required fields, rating bounds
  (0 and 6 rejected, 1 and 5 accepted), the unique-index behavior (same user +
  destination twice rejected; different user or different destination allowed).
- **Customer API** (`reviews.api.test.js`): creation (field-injection rejection —
  `userId`/`status`/`destinationId`/`moderation` in the body all rejected by
  `.strict()`; unpublished-destination rejection; duplicate-review `409`),
  listing (`status:'published'` only, pagination, `summary` aggregation
  correctness after creating/editing/deleting reviews with known ratings),
  retrieval of "my reviews" (any status), editing (owner-only, `404` for another
  user, re-enters `pending` and clears `moderation` on edit), deletion (owner-only,
  `404` cross-user), rate limiting (its own dedicated test with a fresh limiter
  instance, mirroring `auth.rate-limit.test.js`).
- **Admin API** (`admin.reviews.test.js`): authorization (`401`/`403`), listing/
  filtering by status and destination, approve/reject transitions, the required
  `reason` on rejection, audit-log creation with the correct distinct action per
  outcome, hard delete.
- **Referential deletion protection**: extend
  `admin.destinations.test.js`'s existing reference-guard test group with a new
  case — refuse `deleteDestination` while a `Review` references it, succeed once
  the review is removed (same shape as the existing `Trip`/`Favorite` cases in that
  file).
- **Aggregate-rating accuracy**: a dedicated test that creates several reviews with
  known ratings, including some `pending`/`rejected`, and asserts the public
  `summary.average`/`summary.count`/`summary.distribution` only reflects the
  `published` ones.

### Frontend (automatable — Vitest + RTL + jsdom, matching `bookingInquiry.test.jsx`/`myInquiries.test.jsx`'s conventions)

- Review-section rendering: summary numbers, list, pagination/load-more.
- Loading/empty ("no reviews yet")/error states.
- Submission form validation (rating required; title/body length limits) and the
  signed-out → sign-in-redirect path (mirroring
  `bookingInquiry.test.jsx`'s existing "directs a signed-out visitor to sign in"
  test almost exactly).
- Edit/delete controls appear only on the signed-in user's own review
  (`isOwner`-driven, §11) and perform the correct API calls.
- A moderation-pending/rejected review from "my reviews" never appears in the
  public list in the same test run (regression-style assertion against leakage).
- Regression: existing `routing.test.jsx`/destination-page rendering tests continue
  to pass unmodified — proves the new section didn't disturb the existing page.

### Integration / real-database (requires the Docker-backed dev MongoDB, per every prior phase's precedent — **not run as part of this audit**, per the brief's explicit "do not claim tests passed")

- Real persistence across an independent Express-process restart (the exact
  Phase 8 §22 pattern).
- Cross-user isolation with two real accounts.
- Admin authorization and moderation against real data.
- Aggregate rating recomputation after a real edit/delete.
- **Explicit regression check**: submit and progress a real `BookingRequest`
  through its existing lifecycle (as Phase 8 §22 did) *after* Phase 9's code exists,
  confirming its behavior, notifications, and emails are byte-for-byte unchanged —
  this is the concrete way to verify "Phase 9 must not regress Phase 8," not just an
  assertion.
- Cleanup of every test-created record afterward, verified empty, exactly as
  documented in Phase 8 milestone J's real-verification run.

---

## 14. Dependencies, risks, and architectural trade-offs

- **No new runtime dependency is required** for the recommended minimal scope.
  `zod` (validation), `express-rate-limit` (abuse control), and React's default JSX
  escaping (XSS defense for plain-text rendering) already cover every control this
  design needs. A profanity filter or HTML sanitizer *could* be added later, but only
  if real moderation experience shows the manual admin queue isn't sufficient —
  introducing either now would violate brief rule 13.
- **Risk — operator/package review scope creep**: the most likely temptation during
  implementation will be to also let a review reference a package (since
  `BookingRequest` already does). This audit recommends resisting that unless
  explicitly re-scoped, for the operator-attribution reason in §7.
  - **Risk — "verified visit" scope creep**: equally likely, and explicitly flagged
  as a fabrication risk in §7 if implemented from `BookingRequest.status ===
  'confirmed'` alone.
- **Trade-off — dynamic vs. denormalized aggregate rating**: dynamic computation
  (recommended, §6) is simpler and always correct but re-aggregates on every
  destination-page load; a future denormalized counter would be faster at high
  traffic but introduces a drift risk and a second write path to keep correct. Given
  this site's current traffic profile (a curated guide, not a high-volume
  marketplace), dynamic computation is the right trade-off today.
- **Trade-off — hard delete vs. soft delete for a `Review`**: unlike `Destination`/
  `Package`/`BookingRequest`, nothing else references a `Review`, so a hard delete
  (by its owner, or by an admin) is safe and simple — no soft-delete/archive state is
  needed, avoiding unnecessary complexity.

---

## 15. Explicit out-of-scope features

The following are **not** part of the recommended Phase 9 scope, and should not be
built without a separate, explicit re-scoping decision:

- Package reviews.
- Story/article comments.
- Helpful/like votes on reviews.
- Abuse reporting on reviews.
- Any "verified visit"/"verified traveler" badge derived from `BookingRequest` status.
- A profanity filter or HTML-sanitization dependency.
- Denormalized `averageRating`/`reviewCount` fields on `Destination`.
- Any change to `BOOKING_STATUS_TRANSITIONS`, package-snapshot logic, or existing
  email template wording.
- Any AI/LLM integration (explicitly reserved for Phase 10 per the brief).
- Deployment or a remote push of any kind.

---

## 16. Incremental implementation milestones (proposed, not started)

Adjusted slightly from the brief's suggested structure, since 9C/9D as separately
listed would otherwise split "create a review" from "read reviews back correctly"
across two commits that each leave the feature non-functional on its own — every
prior phase's own retrospective (Phase 7/8 `IMPLEMENTATION_PROGRESS.md` entries)
committed a resource's full CRUD+list together per milestone, so this plan follows
that established precedent instead, with the reason documented here per the brief's
own "adjust if the architecture requires a better order, document the reason" rule.

- **9A — Repository audit and feature specification.** *(this document)*
- **9B — `Review` model, indexes, and the destination-deletion reference guard.**
  Acceptance: model tests pass (defaults, validation, unique index);
  `admin.destinations.test.js`'s guard extended and passing; no existing test
  regresses.
- **9C — Customer review API (create/list/get-mine/edit/delete) with pagination and
  the dynamic aggregate-rating summary.** Acceptance: every case in §13's "Customer
  API" bullet passes; cross-user isolation verified; duplicate-review and
  unpublished-destination rejection verified; full existing server suite still
  green.
- **9D — Admin moderation API (list/detail/approve/reject/delete) and audit-log
  integration.** Acceptance: §13's "Admin API" bullet passes; `authorize('admin')`
  enforced; distinct audit actions verified; full existing server suite still green.
- **9E — Frontend review experience on `DestinationPage`** (summary, list,
  pagination/load-more, submission form, sign-in redirect, edit/delete-own
  controls). Acceptance: §13's frontend bullet passes; existing destination-page and
  routing tests unmodified and still green; a manual pass through the page in a
  browser (per this project's own "test the golden path before reporting UI work
  done" standard) confirms the new section doesn't disturb any existing one.
- **9F — Admin moderation frontend** (`AdminReviewsPage`/queue, reusing `DataTable`/
  `Pagination`/`AdminState`/`ConfirmDialog`). Acceptance: approve/reject flows work
  against the real API; a `pending` review never leaks into the public list in any
  test. *(Helpful votes and reporting, if separately approved later, would extend
  this milestone or form their own — not bundled into the MVP per §7.)*
- **9G — Dashboard review statistics** (optional — `bookingRequests`-style real
  aggregation added to `GET /admin/dashboard`). Acceptance: real counts, no
  hardcoded numbers, existing dashboard keys unchanged.
- **9H — Moderation-outcome notification** (optional, only if approved — a new
  `Notification` type, no new email template). Acceptance: notification created on
  publish/reject; existing booking notification behavior unchanged (explicit
  regression check).
- **9I — Comprehensive regression, live database verification, and documentation.**
  Acceptance: full existing + new automated suite green; a live Docker-backed
  MongoDB verification run following §13's integration bullet, including the
  explicit Phase-8-non-regression check, with every test-created record cleaned up
  afterward and verified empty; `docs/DATABASE_SCHEMA.md`/`API_DOCUMENTATION.md`/
  `SECURITY.md`/`ADMIN_DASHBOARD.md` updated and a new `docs/REVIEWS.md` written,
  mirroring `docs/BOOKING_REQUESTS.md`'s structure; `IMPLEMENTATION_PROGRESS.md`
  given a Phase 9 completion summary.

None of 9B–9I have been started. This document does not implement any of them.

---

## 17. Final Phase 9 completion criteria (proposed)

Phase 9 (if approved and fully executed through 9I) should be considered complete
only when:

1. Travelers can submit, edit, and delete their own destination review.
2. A review is not publicly visible until an administrator approves it.
3. The public destination page shows a real, dynamically-computed average rating
   and review count — never hardcoded or fabricated.
4. No "verified visit" claim is made anywhere without a product-owner decision
   confirming the honest-alternative wording in §7 (or that no badge is shown at
   all).
5. Cross-user review access/editing/deletion is impossible (uniform `404`,
   verified by test and by a real cross-user check against live MongoDB).
6. Deleting a destination with existing reviews is refused, consistent with every
   other reference-protected resource.
7. Admin moderation is enforced server-side, not merely hidden in the frontend.
8. Every administrative moderation action is audit-logged.
9. The existing Phase 8 booking-inquiry workflow, its notifications, and its emails
   are verified unchanged (explicit regression check, not an assumption).
10. Full existing + new automated test suite passes; production build succeeds.
11. Documentation listed in §16's milestone 9I is updated.
12. No deployment or remote push has occurred.

---

## 18. Open questions and unresolved assumptions

These require a product-owner or stakeholder decision before (or during) 9B–9I —
listed explicitly as **unresolved**, not answered by this audit:

1. **Should an admin's rejection `reason` be shown to the reviewer?** §9 designs it
   as admin-only (never returned on the public/customer endpoints) by default,
   matching `BookingRequest.adminNotes`'s "never expose to the customer" precedent —
   but a review author arguably has more reason to want to know why their review
   was rejected than a booking customer has to see internal booking notes. This
   audit does not resolve that tension.
2. **Is the "has submitted a booking inquiry for this destination" label (§7) wanted
   at all**, given it still isn't proof of travel? This audit recommends considering
   it as the honest alternative to a fabricated "verified visit" badge, but whether
   to build it, and its exact wording, is a product decision.
3. **Rate-limit thresholds** (§9 suggests ~5/hour as a starting point, mirroring
   `auth.routes.js`'s email-sending limiters) are a guess calibrated against an
   existing *similar* control, not a number derived from any Phase 9-specific
   traffic data (none exists yet).
4. **Whether `title` should be required** — this audit recommends optional (lower
   submission friction), but that's a product-UX call, not a technical constraint.
5. **Whether moderation should default to requiring approval for *every* review, or
   only for reviews from a brand-new account** (a "trusted after N approved
   reviews, auto-publish after that" graduation scheme) — this audit recommends the
   simpler "always require approval" default for Phase 9 and explicitly leaves a
   graduated-trust scheme as a possible, not recommended, future iteration.
6. **Whether this feature should launch at all before there's a realistic plan for
   who moderates incoming reviews** (a one-person admin team reviewing a queue by
   hand doesn't scale indefinitely) — an operational question outside this audit's
   technical scope, but worth surfacing before 9B begins.

---

## Appendix — explicit fact/recommendation labeling key

Every claim above falls into one of these categories; where a section mixes them,
the labels in-line (**Verified fact**, **Recommendation**, **Finding**, **Risk**,
**Trade-off**, **Unresolved**) disambiguate which is which. No file path, model
name, controller name, or component name in this document was invented — every one
was located and read during this audit (§3–§5 list the exact files). Where this
document proposes a *new* file or field that does not yet exist, it is explicitly
marked "new" or appears only in §8/§9/§11/§16's proposal sections, never presented
as something already in the repository.
