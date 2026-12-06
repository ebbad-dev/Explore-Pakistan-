# Database schema

MongoDB via Mongoose. Collections as of Phase 6: `destinations`, `packages` (both from
earlier phases, migrated from the frontend's static data — see `docs/PROJECT_AUDIT.md`
§13), `users` + `sessions` (Phase 5), and `trips` + `favorites` (Phase 6). Field
definitions below are the schemas' own source of truth
(`server/src/modules/*/*.model.js`) — read those files directly for anything this
document doesn't cover.

## `users` (`server/src/modules/users/user.model.js`)

| Field | Type | Notes |
|---|---|---|
| `name` | String, required, trimmed, min 2 chars | |
| `email` | String, required, unique index, trimmed, lowercased | Normalized on write (`set`) so lookups never need a separate case-insensitive query. |
| `passwordHash` | String, required, **`select: false`** | Argon2id. Never returned by a normal query; stripped from every serialized response regardless (`toJSON`/`toObject` transform). |
| `role` | enum `['traveler', 'admin']`, default `'traveler'` | Never settable by any client request — only set at creation (always `'traveler'`) or by `server/src/scripts/createAdmin.js` (always `'admin'`, local-only CLI). |
| `accountStatus` | enum `['active', 'suspended']`, default `'active'` | No endpoint to set this to `'suspended'` yet — reserved for a future moderation feature; `authenticate()` already enforces it (a suspended account is rejected with `403`) so the enforcement exists ahead of the admin tooling to set it. |
| `emailVerified` | Boolean, default `false` | Set `true` by `POST /auth/verify-email`, or directly by `createAdmin.js` (an operator-created account has nothing left to verify by email). |
| `profile` | subdocument, `_id: false` | `phone`, `homeCity`, `interests` (array), `pace` — all optional strings/array, default `''`/`[]`. Editable via `PATCH /users/me`. |
| `verificationTokenHash` | String, default `null`, **`select: false`** | SHA-256 of the plaintext token emailed to the user; the plaintext itself is never stored. |
| `verificationTokenExpiresAt` | Date, default `null`, **`select: false`** | 24 hours from issue. |
| `passwordResetTokenHash` | String, default `null`, **`select: false`** | Same pattern as verification, 1-hour expiry (`passwordResetTokenExpiresAt`). |
| `passwordResetTokenExpiresAt` | Date, default `null`, **`select: false`** | |
| `passwordChangedAt` | Date, default `null`, **`select: false`** | Set by both password reset and password change; compared against a session's `issuedAt` by `authenticate()` to invalidate sessions issued before a credential change. |
| `createdAt` / `updatedAt` | Date | Mongoose `timestamps: true`. |

**Indexes**: `email` (unique, from the field-level `unique: true` — do not also add an
explicit `userSchema.index({ email: 1 })`, Mongoose warns about the duplicate), `role`.

**Protected fields** (`PROTECTED_FIELDS` exported from the model, also independently
enforced by every write path): `role`, `accountStatus`, `passwordHash`, `emailVerified`,
`verificationTokenHash`, `verificationTokenExpiresAt`, `passwordResetTokenHash`,
`passwordResetTokenExpiresAt`, `passwordChangedAt`. None of these are ever accepted from
a request body on any endpoint a normal authenticated user can call.

## `sessions` (managed by `connect-mongo`, no app-level schema)

One document per active session, keyed by session id, with a server-side TTL index
matching the cookie's `maxAge` (7 days) and `autoRemove: 'native'`. The document's own
payload is whatever `express-session` stores — in this app, just `{ userId, issuedAt }`
(see `docs/AUTHENTICATION.md`). Never queried directly by application code; `connect-mongo`
owns its lifecycle entirely.

## `destinations` (`server/src/modules/destinations/destination.model.js`)

Predates Phase 5 — migrated from `src/data/destinations.js`. Key fields: `slug` (unique),
`name`, `region` (enum, 7 Pakistani regions/provinces), `coordinates` (`lat`/`lng`),
`categories`/`bestSeasons`/`styles`/`companions` (enum arrays), `difficulty`, `budgetTier`,
`estimatedDuration` (`minDays`/`maxDays`, validated `min <= max`), free-text fields
(`tagline`, `description`, `highlights`, `culture`, `food`, `practicalInformation`),
`images` (subdocument array: `url`, `alt`, `order`, optional Cloudinary provider fields),
`featured`, `isPublished`. Indexes: `region`, `categories`, `{featured, isPublished}`, and
a text index on `name`/`tagline`/`description` for search.

A destination cannot be hard-deleted while any `Trip` stop, `Favorite`, or (since
Phase 9) `Review` still references it — the admin delete endpoint returns `409` with
the three reference counts instead; see `docs/REVIEWS.md` §4/§14.

## `packages` (`server/src/modules/packages/package.model.js`)

Predates Phase 5 — migrated from `src/data/packages.js`. Key fields: `slug` (unique),
`title`, `destinationSlugs` (array, non-empty), `operator` (`name`, `sourceUrl` — must be
`https://`), `priceAmount`/`currency`/`priceBasis`/`priceQualifier`, `priceVerifiedAt`,
`duration` (`minDays`/`maxDays`, validated), `inclusions`/`exclusions`/`caveats`,
`membershipEligibility` (enum array), `availabilityStatus`, `bookingMode` (always
`'inquiry-only'` — no fake instant-book/payment, see `docs/PROJECT_AUDIT.md` §14),
`isPublished`. Indexes: `destinationSlugs`, `isPublished`, `priceAmount`.

## `trips` (`server/src/modules/trips/trip.model.js`) — Phase 6

A trip belongs to exactly one user; every query from the API is scoped to
`{userId: req.user._id}` — see `docs/API_DOCUMENTATION.md` and `docs/SECURITY.md`.

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId ref `User`, required | Never settable from a request body — set exclusively from the authenticated session. |
| `title` | String, required, 1–80 chars, default `'Untitled trip'` | |
| `startCity` / `startDate` / `season` / `style` / `notes` | String | `startDate` is `YYYY-MM-DD` or empty, validated by regex, not by `Date` parsing (matches the frontend's own convention). |
| `groupSize` | Number, 1–50, default 2 | |
| `budgetTarget` | Number, min 0 | |
| `interests` | String array, max 30 | |
| `days` | Array of day subdocuments, max 60 | See below. |
| `costs` | Subdocument | `roomRate`, `rooms`, `foodPerPersonPerDay`, `transport`, `activities`, `other` (all Number, min 0), `contingencyPct` (0–100). Mirrors the frontend's own budget-calculator inputs (`src/utils/domain.js`) field-for-field — this phase did not invent a new budget model. |
| `packages` | Array of `{ packageId, quantity }`, max 50 | |
| `status` | enum `['active', 'archived']`, default `'active'` | Reserved for a future soft-archive feature; no frontend UI yet. `DELETE /trips/:id` is a real hard delete today, not a status change. |
| `sourceLocalId` | String, default `null` | Set only by the guest-data import flow (`POST /trips/import`) — the local trip's own client-generated id, used to make re-importing idempotent. |
| `createdAt` / `updatedAt` | Date | Mongoose `timestamps: true`. |

**Day subdocument** (`_id: false` — the `id` field below is the real identifier,
client-controlled rather than a Mongo-generated ObjectId, so the server shape can round-trip
through the frontend's existing local shape without inventing new ids for every day/stop):
`id` (String, required), `notes` (String, max 2000), `stops` (array, max 20 per day).

**Stop subdocument** (`_id: false`): `id` (String, required), `destinationSlug` (String,
required — the identifier the client sends), `destinationId` (ObjectId ref `Destination`,
required — resolved server-side from the slug), `destinationName` (String, required — a
denormalized snapshot, so a historical itinerary stays meaningful even if the destination
is later renamed, edited, or unpublished), `note` (String, max 160).

**Indexes**: `{userId: 1, updatedAt: -1}` (the `GET /trips` list sort); `{userId: 1,
sourceLocalId: 1}` unique, with a **partial filter** (`sourceLocalId: {$type: 'string'}`)
so the uniqueness constraint only applies to imported trips — an ordinary trip's
`sourceLocalId` is `null` and never collides with another ordinary trip's.

## `favorites` (`server/src/modules/favorites/favorite.model.js`) — Phase 6

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId ref `User`, required | |
| `destinationId` | ObjectId ref `Destination`, required | |
| `destinationSlug` | String, required | Denormalized alongside `destinationId` so the API layer never needs an extra lookup just to report which slug a favourite is for. |
| `createdAt` | Date | `timestamps: { createdAt: true, updatedAt: false }` — a favourite is never "updated", only created or removed. |

**Indexes**: `{userId: 1, destinationId: 1}` unique (the core duplicate-prevention
constraint — a user can only favourite a given destination once, enforced at the database
level, not just in application code); `{userId: 1, createdAt: -1}` (list ordering).

## `stories` (`server/src/modules/stories/story.model.js`) — Phase 7

Migrated from `src/data/stories.js` (nine existing editorial stories) via the idempotent
`server/src/scripts/migrateStories.js`. Confirmed by the Phase 7 audit to be purely
editorial content — no author/journal concept exists in the source data, so `authorName`
is a fixed publication byline, not a `User` reference.

| Field | Type | Notes |
|---|---|---|
| `slug` | String, unique, required | |
| `title` | String, required, max 160 | |
| `category` | String enum (`STORY_CATEGORY_IDS`, 8 values), required | Mirrors `src/data/stories.js`'s `STORY_CATEGORIES`. |
| `destinationSlugs` | [String], default `[]` | |
| `dek` | String, max 400, default `''` | Standfirst/summary. |
| `sections` | [{ `heading`: String required max 160, `body`: String required max 4000 }], max 40 | The story's body has always been a sequence of labelled sections, not one free-text blob — the migrated shape mirrors that exactly. |
| `pullQuote` | String, max 400, default `''` | |
| `coverImage` | `{ url: String or null, alt: String }` | The source data never had a stored cover image — one was always derived at render time from a related destination's photos (`storyImage()` in `src/main.jsx`). The migration script resolves and persists a real one once, here. |
| `authorName` | String, default `'Explore Pakistan Editorial'`, max 120 | |
| `featured` | Boolean, default `false` | |
| `isPublished` | Boolean, default `true` | |
| `publishedAt` | Date, default `null` | Set the first time a story becomes published, not re-set on every edit. |

**Indexes**: `category`; `{isPublished, featured}`; a text index on `title`/`dek`.

## `auditlogs` (`server/src/modules/admin/auditLog.model.js`) — Phase 7

Records administrative mutations only when they succeed (`recordAuditLog()`, called
from every admin create/update/delete/publish/status-change controller). Writing an
entry never fails the real request it's logging — a logging failure is caught and only
`console.error`'d. Not editable through any admin CRUD endpoint; there is no update or
delete route for this collection.

| Field | Type | Notes |
|---|---|---|
| `actorUserId` | ObjectId ref `User`, required | The administrator who performed the action. |
| `action` | String, required | e.g. `destination.publish`, `package.price-change`, `user.suspend`, `image.upload` — distinct values for semantically different mutations, not just the resource's generic CRUD verb. |
| `resourceType` | String, required | `Destination`, `Package`, `Story`, `User`, `Image`. |
| `resourceId` | ObjectId, optional | `null` for resources without a persisted id of their own (e.g. an uploaded image, which is identified by its Cloudinary `providerPublicId` instead). |
| `summary` | String, required | Human-readable, e.g. `Suspended account "traveler@example.com".` |
| `metadata` | Mixed, default `{}` | Sanitized via a `FORBIDDEN_METADATA_KEYS` denylist before being written — strips anything that looks like a password/token/session field, as defense-in-depth on top of the fact that no caller passes those in to begin with. |
| `createdAt` | Date | `timestamps: { createdAt: true, updatedAt: false }` — an audit entry is never updated. |

**Indexes**: `createdAt` (recent-first listing); `{resourceType, createdAt}`;
`{actorUserId, createdAt}`.

This is ordinary database-level logging, not a tamper-proof or append-only store — no
claim of cryptographic immutability is made, since the database and infrastructure do
not actually enforce one.

## `bookingrequests` (`server/src/modules/booking-requests/bookingRequest.model.js`) — Phase 8

A genuine inquiry record, never a reservation. See `docs/BOOKING_REQUESTS.md` for the
full lifecycle; this is the field reference.

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId ref `User`, required | |
| `requestNumber` | String, unique, required | Human-readable reference, e.g. `EP-20260601-ABCDEF` (`generateRequestNumber()`). |
| `idempotencyKey` | String, default `null` | Present only for requests created via the `Idempotency-Key` header. |
| `packageId` | ObjectId ref `Package`, required | The live reference — checked before a package can be hard-deleted. |
| `packageSnapshot` | subdocument (`slug`, `title`, `operatorName`, `operatorSourceUrl`, `destinationSlugs`, `durationLabel`, `priceAmount`, `currency`, `priceBasis`, `priceQualifier`, `priceVerifiedAt`) | Built server-side from the real `Package` at creation time; never updated afterward, even if the live package changes. |
| `startDate` / `endDate` | String (`'YYYY-MM-DD'`), required | Same convention as `Trip.startDate` — deliberately not a `Date`, to avoid timezone-shift bugs. |
| `travelerCount` | Number, required, 1–50 | |
| `flexibleDates` | Boolean, default `false` | |
| `customerName` / `customerEmail` | String, required | Copied from the authenticated session at creation, never from the request body. |
| `customerPhone` | String, default `''` | |
| `preferredContactMethod` | String enum (`email`\|`phone`\|`whatsapp`), required | |
| `additionalRequirements` | String, max 1000, default `''` | |
| `status` | String enum (`BOOKING_STATUS_IDS`, 7 values), default `'pending'` | |
| `statusHistory` | [subdocument] (`fromStatus`, `toStatus`, `message`, `actorRole`, `actorUserId`, `createdAt`), max 50 | Customer-visible. |
| `adminNotes` | [subdocument] (`adminUserId`, `note`, `createdAt`), max 100 | **Private** — never selected into any customer-facing response. |
| `confirmation` | subdocument or `null` (`method`, `reference`, `confirmedAt`, `recordedByAdminId`, `internalExplanation`) | Set only when an administrator explicitly records genuine operator confirmation. |

**Indexes**: `{userId, createdAt}` (list ordering); `{userId, idempotencyKey}` unique,
**partial** (`idempotencyKey: {$type: 'string'}`, mirroring `Trip.sourceLocalId`'s
pattern — unique per user, never applies to a request created without a key);
`{status, createdAt}` (admin filtering); `{packageId}` (the deletion-guard query);
a text index on `customerEmail`/`customerName`/`requestNumber` (admin search).

`BOOKING_STATUS_TRANSITIONS` (exported alongside the model, not stored in the
database) is the explicit, server-side-only transition matrix every status change is
checked against — see `docs/BOOKING_REQUESTS.md`.

## `reviews` (`server/src/modules/reviews/review.model.js`) — Phase 9

A customer rating/review of a single **destination**. See `docs/REVIEWS.md` for the
full lifecycle; this is the field reference.

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId ref `User`, required | |
| `destinationId` | ObjectId ref `Destination`, required | **No denormalized `destinationSlug`** — a destination's `slug` is admin-editable, so a cached copy here could silently go stale; the current slug/name is always resolved live through this reference. |
| `rating` | Number, required | Integer, 1–5 (`min`/`max` + a `Number.isInteger` validator). |
| `title` | String, max 120, default `''` | Optional. |
| `body` | String, max 2000, default `''` | Optional — a rating alone is a complete review. |
| `status` | String enum (`pending`\|`published`\|`rejected`), default `'pending'` | |
| `moderation` | subdocument or `null` (`moderatedByAdminId`, `moderatedAt`, `reason`) | `null` while `pending`; required (schema-level) once present; a `pre('validate')` hook additionally requires its presence whenever `status === 'rejected'`. |

**Indexes**: `{userId, destinationId}` **unique** (the real, concurrency-safe
duplicate-review guard — not just an application-level check);
`{destinationId, status, createdAt}` (the public destination-review listing);
`{status, createdAt}` (the admin moderation queue).

## `notifications` (`server/src/modules/notifications/notification.model.js`) — Phase 8, extended Phase 9

| Field | Type | Notes |
|---|---|---|
| `userId` | ObjectId ref `User`, required | |
| `type` | String enum (`NOTIFICATION_TYPE_IDS`) | Booking-specific at first (Phase 8); Phase 9 adds `review.published`/`review.rejected` to the same enum — no new model or collection. |
| `title` | String, required, max 200 | |
| `message` | String, required, max 1000 | |
| `resourceType` | String, required | `BookingRequest` or, since Phase 9, `Review`. |
| `resourceId` | ObjectId, default `null` | |
| `readAt` | Date, default `null` | |
| `createdAt` | Date | `timestamps: { createdAt: true, updatedAt: false }`. |

**Indexes**: `{userId, createdAt}` (list ordering); `{userId, readAt}`
(unread-count/filter queries).
