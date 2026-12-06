# Trips and favourites (Phase 6)

What changed, why it's structured the way it is, and how to verify it still works. See
also `docs/PHASE_6_AUDIT.md` (the pre-implementation audit of the existing local-only
feature), `docs/API_DOCUMENTATION.md` (`/trips`, `/favorites`), `docs/DATABASE_SCHEMA.md`
(`trips`, `favorites` collections), and `docs/SECURITY.md` (ownership/concurrency
guarantees).

## What this phase did

Before Phase 6, the trip planner and favourites lived entirely in `localStorage`
(`usePersistentState`, keys `trips`/`favorites`) — a guest's data, or a signed-in user's
data, never left their own browser. Phase 6 migrates both to the database for a
signed-in user, so trips and favourites created on one device are there after logging in
on another, while **guests keep working exactly as before** and **nothing about the
existing trip-planner UI changed** — the brief was explicit that this is a migration, not
a redesign.

## Architecture: one adapter layer, zero UI changes

The frontend's trip object has always had a particular shape (`src/utils/domain.js`'s
`newTrip()`/`newDay()`): `{ id, name, days: [{ id, notes, stops: [{ id, destinationId,
note }] }], costs, packages, ... }`, where `stop.destinationId` has always actually held
a destination **slug** (confirmed in the Phase 6 audit — `getDestination()` takes a
slug). The server's `Trip` model, for good reasons of its own (see `docs/
DATABASE_SCHEMA.md`), separates that into `destinationSlug` (string), `destinationId`
(a real ObjectId), and `destinationName` (a snapshot), and calls the trip's name `title`
instead of `name`.

Rather than changing `TripList`, `TripEditor`, `AddStopDialog`, or any budget-calculation
code to speak the server's shape, `src/services/api/trips.js` is the **only** place that
knows about the difference — `tripFromServer()` and `patchToServer()` translate in both
directions. Every other part of the app, whether a guest's trip is coming from
`localStorage` or a signed-in user's trip is coming from the server, sees the exact same
local shape it always has.

```
UI components (TripList, TripEditor, ...) — unchanged, read/write the local trip shape
          ▲                                          │
          │ local shape                              │ local shape
          │                                          ▼
                    AppProvider (src/main.jsx)
          │                                          │
          │ guest: localStorage            signed in:│ server shape, via trips.js's
          ▼                                          ▼ tripFromServer/patchToServer
     usePersistentState                    GET/POST/PATCH/DELETE /api/v1/trips
```

`src/services/api/favorites.js` does the equivalent, simpler translation: the rest of
the app has always worked with a flat array of destination slugs, and the server returns
full destination records (plus `favoritedAt`) — `listFavoriteSlugs()` just reduces that
down to the slugs.

## Signed-in vs. guest, at a glance

| | Guest | Signed in |
|---|---|---|
| Where trips/favourites live | `localStorage`, this browser only | MongoDB, via the session |
| `AppProvider`'s `trips`/`favorites` | `localTrips`/`known(localFavoritesRaw)` | `serverTrips`/`known(serverFavoriteSlugs)` |
| `createTrip`/`duplicateTrip`/`deleteTrip` | Synchronous-feeling (still `async`, resolves immediately) | Awaits the real API call before resolving |
| `updateTrip` | Writes straight to `localStorage` | Optimistic local update + a short (800ms) debounced `PATCH`, so rapid edits (e.g. typing a note) don't fire one request per keystroke |
| `toggleFavorite` | Writes straight to `localStorage` | Optimistic update, rolled back with a toast if the request fails |
| On sign-out | — | Server trips/favourites are dropped from state (not deleted — just no longer shown; they're still in the database for next login) |

`createTrip`, `updateTrip`, `deleteTrip`, `duplicateTrip`, and `toggleFavorite` all take
the same arguments and live at the same `useApp()` context keys regardless of signed-in
state — every call site in the UI is written once and works for both.

### Why `createTrip`/`duplicateTrip`/`deleteTrip` became `async`

Before this phase, these three were synchronous — a trip was created the instant the
function returned, because it only ever touched `localStorage`. For a signed-in user, a
trip doesn't really exist until the server confirms it, so callers that navigate to the
new trip's page or show a "saved" toast need to wait for that confirmation first. All
three now always return a `Promise` (even on the guest path, where they resolve
immediately) so every caller can `await` them uniformly rather than branching on
signed-in state itself. The ~5 call sites that create/duplicate/delete a trip
(`TripPickerDialog`, `TripList`, `TripEditor`, `AssistantReply`) were updated to `await`
accordingly.

## Guest data migration

The one piece of this phase explicitly marked critical by the brief: a guest's existing
local trips/favourites must not silently disappear when they create an account or sign
in.

**What's offered, and when.** `AppProvider` watches for a signed-in session whose server
data has finished loading; if this device still has any local trips or favourites *and*
the user has never been asked before (`guestImportHandled`, persisted), a single dialog
offers to import them — never automatic, and never repeated once the user chooses either
option.

**What import actually does.**
1. Local trips are sent to `POST /trips/import`, each tagged with its own
   client-generated `id` as `sourceLocalId`.
2. Local favourite slugs are each sent through the existing, already-idempotent
   `POST /favorites/:slug` — no separate favourites-import endpoint exists, because
   there's nothing to deduplicate that the favourite model's own unique index doesn't
   already handle.
3. Only the items the server confirms it now has a record of (newly imported trips,
   already-imported trips, successfully added favourites) are removed from
   `localStorage`. Anything that failed — most likely a trip referencing a destination
   that no longer exists — **keeps its original local copy** and is reported in a
   completion summary, rather than being silently dropped.

**Retrying a partial failure (Phase 7.1 maintenance fix).** The very first version of
this feature (Phase 6) reported a partial failure in the completion summary but offered
no way to act on it beyond leaving the record in local storage forever. A second,
persisted flag — `guestImportHasFailedItems` — is now set whenever an actual import
attempt (not a skip) leaves something unimported, and the account page (`/account`,
"This device" panel) shows a "Retry import" button exactly when that flag is set and
there's still local data left. Clicking it re-runs the same import logic against
whatever is still local — which, by construction, is only ever the items that didn't
make it in last time, since everything the server already confirmed was already removed
from `localStorage`. This deliberately does **not** reopen the automatic "Bring your
saved trips along?" dialog: that dialog is offered at most once per device
(`guestImportHandled`), so a user who chose "Not now" is never nagged, and a user whose
import partially failed is never nagged either — only given a way to try again when they
choose to. Duplicate prevention during a retry relies on the same mechanism as the first
attempt: a trip that already succeeded is no longer in `localStorage` to resend, and the
`{userId, sourceLocalId}` unique index means even an accidental resend would be treated as
"already imported," not a duplicate. Verified by
`src/guestImport.test.jsx`'s "offers a manual retry after a partial failure" test, which
simulates one trip importing and one failing, drives the retry button, and confirms the
second attempt only resends the still-local trip.

**Why it's safe to run more than once.** `{userId, sourceLocalId}` is a real unique
index in the database (partial — it only applies to trips that have a `sourceLocalId` at
all, so it never affects an ordinary trip). Importing the same local trip a second time,
or two import requests racing each other, both resolve to "already imported" rather than
a duplicate — verified by dedicated tests (`server/tests/trips.import.test.js`) including
an explicit concurrent-request case.

## Budget handling

The existing budget calculator (`src/utils/domain.js`'s `tripBudget()`) was not touched —
it's still a pure, client-side function that derives an estimate from a trip's `costs`
and `packages` fields using live destination/package prices. The server's `costs`
subdocument mirrors that same shape field-for-field (see `docs/DATABASE_SCHEMA.md`) so a
saved-and-reopened trip's budget inputs round-trip exactly; the server does not attempt
to independently verify or recompute a "real" total — these have always been estimates,
never payments or verified quotes, and this phase didn't change that.

## Testing this feature

- **Models**: `server/tests/trip.model.test.js`, `favorite.model.test.js` — defaults,
  required fields, the `sourceLocalId` partial-unique-index behavior, the favourite's
  unique index.
- **APIs**: `server/tests/trips.api.test.js`, `favorites.api.test.js`,
  `trips.import.test.js` — CRUD, ownership/cross-user isolation, pagination, destination
  resolution, CSRF, idempotency and concurrency, partial-batch import failure.
- **Frontend service layer**: `src/services/api/trips.test.js`, `favorites.test.js` — the
  local-shape ↔ server-shape translation in both directions, and the CSRF-then-mutate
  call sequence for every mutating call.
- **Frontend integration**: `src/guestImport.test.jsx` — the full offer → import → clear
  flow, the skip path (data preserved, never asked again), and the no-local-data case.
- **Real database**: see `docs/IMPLEMENTATION_PROGRESS.md`'s Phase 6 milestone H for the
  live-server, real-MongoDB verification run (create/read/update/delete, persistence
  across an independent process, cross-user isolation) — not something `npm test` alone
  can prove.

## Known limitations

See `docs/IMPLEMENTATION_PROGRESS.md`'s Phase 6 "Known limitations" section (membership
trip-count limits remain frontend-only; collections/comparison/visited/stories/packing
were out of scope for this phase; `Trip.status` has no UI yet). The guest-import retry
gap noted there was addressed as a Phase 7 maintenance item — see "Retrying a partial
failure" above.
