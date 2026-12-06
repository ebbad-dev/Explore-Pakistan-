# Phase 7 audit — admin dashboard and content management

Repository inspection performed before writing any Phase 7 code, per the brief's
explicit Phase Zero requirement. Read in full: `docs/PROJECT_AUDIT.md`, `docs/
IMPLEMENTATION_PROGRESS.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_DOCUMENTATION.md`,
`docs/SECURITY.md`, `docs/AUTHENTICATION.md`, `docs/TRIPS_AND_FAVORITES.md`, and the
actual source referenced below. Git history confirmed clean and up to date through
`0f751c5` (Phase 6 milestone I) before this audit began.

## 1. Existing administrative capabilities (today)

- **Role model already exists**: `User.role` is `'traveler' | 'admin'` (`server/src/
  modules/users/user.model.js`). Never settable from any public request body.
- **The only way to create an admin account** is the local CLI `server/src/scripts/
  createAdmin.js` — prompts for name/email/password, hashes with Argon2id, sets `role:
  'admin'`, `emailVerified: true`. No HTTP endpoint exists for this, by design. Phase 7
  must not add one, and must not add a way to promote a traveler to admin through any
  normal management form (per the brief).
- **`authorize(...roles)` middleware already exists** (`server/src/middleware/auth.js`)
  and is already exercised by a real route: `GET /api/v1/users` (admin-only user list,
  `authenticate` + `authorize('admin')`). Phase 7's admin routes reuse this exact
  middleware — nothing new needs to be built for authorization itself.
- **`accountStatus`** (`'active' | 'suspended'`) already exists on `User` and is already
  enforced by `authenticate()` (a suspended account's session is rejected with `403`
  before a request even reaches a route handler). **No endpoint currently sets it** —
  this is the gap `PATCH /admin/users/:id/status` fills.
- There is **no dashboard, no destination/package/story/user management UI, no audit
  log, and no image-upload capability** anywhere in the current code. Phase 7 is
  building these from nothing, not extending a partial admin feature.

## 2. Existing data structures relevant to this phase

### Destination (`server/src/modules/destinations/destination.model.js`)

Already a complete, validated schema: `slug` (unique), `name`, `region` (7-value enum),
`area`, `coordinates` (`lat`/`lng`, range-validated), `categories`/`bestSeasons`/
`styles`/`companions` (enum arrays), `estimatedDuration` (`minDays`/`maxDays`, order
enforced by a `pre('validate')` hook), `budgetTier`, `difficulty`, `hiddenGem`,
`tagline`, `description` (paragraph array), `highlights`, `culture`, `food`,
`practicalInformation`, `relatedDestinationSlugs`, `images` (subdocument array: `url`,
`alt`, `order`, `provider: 'local'|'cloudinary'`, `providerPublicId`, `licenseUrl`,
`credit` — **the `cloudinary` provider value and `providerPublicId` field already exist
on the schema**, unused until now), `featured`, `isPublished`. Indexes: `region`,
`categories`, `{featured, isPublished}`, and a text index on `name`/`tagline`/
`description`.

**Existing enums are exported** as `DESTINATION_ENUMS` from the model — the admin
validation schemas must import and reuse these, never redeclare a second copy that could
drift.

**Existing public routes** (`destination.routes.js`) only ever query `{isPublished:
true}` — this constraint is enforced in the controller itself (`destination.
controller.js`), not just convention, so adding admin routes alongside the public ones
cannot accidentally loosen what a guest can see.

### Package (`server/src/modules/packages/package.model.js`)

Already complete: `slug` (unique), `title`, `destinationSlugs` (non-empty array),
`operator.{name, sourceUrl}` (`sourceUrl` regex-enforced `https://`), `priceVerifiedAt`
(required), `priceValidUntil` (unused by migrated data, present for forward
compatibility), `priceAmount`/`currency`/`priceBasis`/`priceQualifier`, `durationLabel`,
`duration.{minDays,maxDays}` (order-enforced), `departureContext`, `inclusions`/
`exclusions`/`caveats`, `membershipEligibility`, `availabilityStatus`, **`bookingMode`
is a single-value enum `['inquiry-only']`** — the schema itself makes any other value
impossible, not just a default; Phase 7's admin package form must not expose a control
that could set anything else. `isPublished`.

### Stories (`src/data/stories.js`, frontend-only — **no backend model exists yet**)

Inspected the actual array (9 entries, confirmed count matches `docs/PROJECT_AUDIT.md`).
Real shape: `{ id, title, category, destinationIds: [slug...], dek, sections: [{
heading, body }], pullQuote }`. **No `author` field, no cover-image field, no
`publishedAt`, no explicit body/content string** (content is the `sections` array).

**Determination (per the brief's explicit instruction to check, not assume): this is
purely editorial content, written by the site, not user travel journals.** There is no
authorship concept anywhere in the current data or UI — a story's "author" is implicitly
Explore Pakistan itself. The separate, pre-existing `storyBookmarks` feature (`main.jsx`,
`usePersistentState('stories', ...)`) is a **user's personal reading-list bookmark of
these editorial stories by id** — the same shape/pattern as the old local favourites
array Phase 6 migrated — and is a completely different thing from the stories
themselves. **Decision: migrate the 9 editorial `STORIES` records into a new `Story`
collection (Milestone B); do not touch `storyBookmarks`, which stays local-only, exactly
as collections/comparison/visited/packing were explicitly left alone in Phase 6.** The
brief's "do not migrate story bookmarks or user journals prematurely" instruction is
consistent with this — there's nothing calling itself a journal in the current data to
begin with.

A story's **cover image is not stored on the story at all today** — `storyImage(s)`
(`main.jsx`) dynamically borrows a destination's existing image by matching keyword
hints against that destination's `images[].alt`/`title`/`caption`, with an index-based
fallback. The new `Story` model needs its own `coverImage` field (the brief's suggested
field list includes one); the migration script will need to resolve a real image URL
per story using the same matching logic so the migrated record has an actual, correct
cover rather than a placeholder — using `storyImage()`'s existing logic/data, not
inventing new image content.

`STORY_CATEGORIES` (`src/data/stories.js`) is the fixed 8-category taxonomy
(`labelOf(STORY_CATEGORIES, s.category)` is how the frontend renders a label) — the new
model should validate `category` against this same list, imported, not redeclared.

### Users (`server/src/modules/users/user.model.js`, `user.controller.js`)

Already covered above (§1). `GET /api/v1/users` (admin-only, paginated) already exists
and is the pattern Phase 7's richer admin user list/search/filter extends, not replaces.
No endpoint changes a user's `accountStatus` or `role` today.

## 3. New backend models required

1. **`Story`** (new) — see §2 above for fields; `slug` unique, `isPublished`,
   `featured`, `publishedAt`, timestamps.
2. **`AuditLog`** (new) — `actorUserId` (ref `User`), `action` (string, e.g.
   `'destination.update'`), `resourceType`, `resourceId`, `summary`, `metadata`
   (sanitized, arbitrary-shape object — never a password/session/CSRF/token value),
   `createdAt` only (no `updatedAt` — a log entry is never edited, see §10 of the
   brief). No app-level route or controller will ever expose an update/delete on this
   collection.
3. **No new model needed for destinations/packages/users admin management** — these
   reuse the existing `Destination`/`Package`/`User` models exactly as they are; Phase 7
   adds new *routes* and *validation schemas* for them, not new schemas.
4. **Image metadata** does not need its own top-level collection — a destination's
   `images[]` subdocument array already has every field an uploaded image needs
   (`provider`, `providerPublicId`, `url`, `credit`, `licenseUrl`); Cloudinary uploads
   populate that same array.

## 4. Proposed APIs

All under `/api/v1/admin`, every route `authenticate` + `authorize('admin')`, matching
the brief's §12 list exactly:

- `GET /admin/dashboard`
- `GET/POST /admin/destinations`, `GET/PATCH/DELETE /admin/destinations/:id`
- `GET/POST /admin/packages`, `GET/PATCH/DELETE /admin/packages/:id`
- `GET/POST /admin/stories`, `GET/PATCH/DELETE /admin/stories/:id`
- `PATCH /admin/users/:id/status`
- `GET /admin/audit-logs`

Plus, for the public-facing side of the new Story collection (not under `/admin`,
alongside the existing public destination/package routes): `GET /stories`, `GET
/stories/:slug` — needed so the frontend's existing `/stories`/`/stories/:id` pages can
eventually read from the database the same way Phase 4 did for destinations/packages
(out of scope to wire up the frontend pages themselves this phase unless time permits —
the brief's milestone F is specifically the *admin* story interface, not the public
one — but the public read routes are trivial to add alongside the admin ones and avoid
a second migration later).

Image upload: `POST /admin/images` (or nested under the owning resource, e.g. `POST
/admin/destinations/:id/images`) — decided during Milestone H once the Cloudinary
provider abstraction is written; kept admin-only either way.

## 5. Frontend integration plan

- **Routing**: `main.jsx`'s `<App>` currently wraps every route in the public `Layout`
  (header/nav) unconditionally. Admin needs its own layout (sidebar + top bar), so
  `App()` is restructured to branch *before* that wrapping: one top-level `<Route
  path="/admin/*" element={<AdminApp />} />` sitting alongside a second top-level
  `<Route path="*" element={<Layout>...all existing public routes...</Layout>} />` —
  every existing public `<Route>` element stays exactly as it is today, just nested one
  level deeper structurally. `AdminApp` (new, `src/admin/`) owns its own nested
  `<Routes>` for `/admin`, `/admin/destinations`, `/admin/destinations/:id`, etc., each
  wrapped in a `RequireAdmin` guard that reads `profile` from the existing `useApp()`
  context (`profile.signedIn && profile.role === 'admin'`, both fields already present
  on `profile` since Phase 5) and redirects/shows a clear message otherwise. This guard
  is explicitly UX-only, per the brief — every real enforcement is server-side
  `authenticate`+`authorize('admin')`, already proven in Phase 5/6.
- **API client**: new `src/services/api/admin.js` (destinations/packages/stories/users/
  dashboard/audit-log calls) following the exact pattern already established by `trips.
  js`/`favorites.js` — `apiFetch`/`mutateWithCsrf` from the existing `client.js`/`csrf.
  js`, no new HTTP layer invented.
- **New directory** `src/admin/` exactly as the brief suggests (`layouts/`,
  `components/`, `pages/`, `services/` — reusing `src/services/api/admin.js` rather than
  duplicating a second services folder; the brief's suggested `admin/services/` is
  satisfied by importing the top-level one).
- `AppProvider` (`main.jsx`) is **not** changed to hold admin state — the admin pages
  manage their own list/pagination/filter state locally (same pattern `ExplorePage`
  already uses for the public destination list), since this is operator tooling, not
  something the rest of the app needs to read.

## 6. Security requirements (restating what already exists vs. what's new)

- `authenticate` + `authorize('admin')` on every `/admin/*` route — both middleware
  functions already exist and are already proven in production-shaped tests (Phase 5's
  `GET /api/v1/users`). Nothing new to build here, only to apply consistently.
- **Self-protection on `PATCH /admin/users/:id/status`**: must reject outright if
  `req.params.id === req.user._id.toString()` (no self-suspend/self-anything), and must
  reject if the target user's `role === 'admin'` (no suspending a fellow admin through
  this ordinary endpoint) — both checks server-side, both independent of whatever the
  frontend does or doesn't show.
- **No role-change surface at all** — `PATCH /admin/users/:id/status` only ever touches
  `accountStatus`, never `role`; there is no endpoint in this phase that can change a
  user's role, matching "never allow... promote arbitrary travelers to admin through a
  normal management form."
- **CSRF** on every mutating admin route — reuse the existing `doubleCsrfProtection`
  middleware, same as trips/favorites/auth.
- **Audit log writes only on success**, after the mutation they describe has actually
  committed — never logged speculatively before an operation that might fail.
- **Image upload validation**: file type and actual image content (not just the
  extension) must be checked before anything reaches Cloudinary — exact approach
  decided in Milestone H.

## 7. Migration requirements

- **Stories**: new idempotent `server/src/scripts/migrateStories.js`, modeled directly
  on `seed.js`'s existing pattern (import the frontend's real `src/data/stories.js`,
  upsert by slug derived from each story's existing `id` — `id` already reads as a slug,
  e.g. `'lahore-walled-city-after-dark'`, no transformation needed — report inserted/
  updated/unchanged counts, verify round-trip against source afterward). Must resolve
  and store a real `coverImage` per story using the existing `storyImage()` matching
  logic (ported server-side or precomputed), not a placeholder.
- **No destructive re-seed of destinations/packages** — Milestone B/C/D only add new
  collections/routes, never re-run or modify `seed.js`'s existing behavior.
- **No backup tooling exists in this repo** for a Mongo collection snapshot; given the
  story migration only *adds* a brand-new collection and touches nothing existing, and
  given `mongodump`/`mongorestore` aren't part of this project's toolchain, the
  practical equivalent of "take a backup before any schema migration that could modify
  persistent data" here is: run the migration against the local dev database first (as
  the brief separately requires), confirm the idempotency/verification checks pass, and
  note that this phase introduces no migration that *alters or deletes* an existing
  collection's documents — only additive changes (a new collection, new fields on
  existing schemas defaulting safely for already-seeded documents).

## 8. What Phase 7 will not touch

- `storyBookmarks` (local-only reading-list feature) — stays exactly as it is.
- Collections, comparison, visited/passport, recently-viewed, packing list, membership
  simulation — all still out of scope, unchanged since the Phase 6 audit.
- No booking/reservation collection is invented — the brief explicitly forbids inventing
  booking statistics before a booking collection exists, so the dashboard's statistics
  are limited to users/destinations/packages/stories/audit activity, nothing booking-
  shaped.
- No destructive delete for destinations/packages that are referenced elsewhere (trips
  reference destinations by slug+snapshot, so a destination can safely be unpublished
  without breaking a historical trip's display — see `docs/DATABASE_SCHEMA.md`'s `Trip`
  stop subdocument, which already snapshots `destinationName`). Hard delete is only
  offered where nothing references the record, decided per-resource during
  implementation.
