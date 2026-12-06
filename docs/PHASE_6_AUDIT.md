# Phase 6 audit — trip planner and favourites, as they exist today

Written before any Phase 6 code, per the brief's explicit "inspect before implementing"
requirement. Everything below is read directly from `src/main.jsx`, `src/utils/
domain.js`, `src/utils/storage.js`, `src/hooks/usePersistentState.js`, and `src/data/
membership.js` — not recalled from memory.

## 1. Current trip object structure

Built by `newTrip()`/`newDay()` (`src/utils/domain.js:247-264`):

```jsonc
{
  "id": "trip_xxxxx",            // uid('trip') — client-generated, not a Mongo id
  "name": "Untitled trip",
  "startCity": "Islamabad",       // one of src/data/taxonomy.js's CITIES ids
  "startDate": "",                // "YYYY-MM-DD" string or "" — optional
  "season": "",                   // one of SEASONS ids, or ""
  "groupSize": 2,
  "budgetTarget": 0,              // PKR, optional, 0 = not set
  "style": "",                    // one of STYLES ids, or ""
  "interests": [],                // array of CATEGORIES ids
  "notes": "",
  "days": [
    { "id": "day_xxxxx", "notes": "", "stops": [
      { "id": "stop_xxxxx", "destinationId": "hunza", "note": "" }
    ] }
  ],
  "costs": { "roomRate": 0, "rooms": 1, "foodPerPersonPerDay": 0, "transport": 0, "activities": 0, "other": 0, "contingencyPct": 10 },
  "packages": [ { "packageId": "tt-hunza", "quantity": 2 } ],
  "createdAt": "2026-...isoString"
}
```

- `destinationId` and `packageId` are **slugs** (`hunza`, `tt-hunza`), not database ids —
  confirmed via `src/services/api/normalize.js`, which maps the backend `Destination.slug`
  / `Package.slug` straight onto the frontend's `id` field. `getDestination(id)` /
  `getPackage(id)` (`src/utils/domain.js`) look up by this slug.
- `days`/`stops` carry their own client-generated ids (`uid('day')`/`uid('stop')`, from
  `src/utils/format.js`'s `uid()` — a short random string, not a Mongo ObjectId and not
  guaranteed globally unique, only unique enough for React keys and in-browser editing).
- **No per-trip concurrency/version field exists today** — there's never been more than
  one browser editing a trip at once, so there was never a reason for one.
- `trip.name` is the only place the brief's "trip title" concept exists — it's called
  `name`, not `title`.

## 2. Current favourite representation

Not an object at all — `favorites` is a flat array of destination slugs, persisted
directly (`usePersistentState('favorites', [], isStringArray)`,
`src/main.jsx:355`/`371`):

```jsonc
["hunza", "skardu", "fairy-meadows"]
```

`toggleFavorite(id)` (`src/main.jsx:445-450`) adds/removes a slug and fires a toast; `app.
favorites` is filtered through `known()` on every render to silently drop any slug that no
longer resolves via `getDestination()` (treats storage as untrusted, already handles a
destination having disappeared).

**Collections** (`app.collections`, `createCollection`/`renameCollection`/
`deleteCollection`/`toggleInCollection`) are a related but separate local-only feature —
named groups of destination slugs, `{ id, name, destinationIds: [] }` — gated by the
membership plan's `collections` limit. **The brief's Phase 6 scope is explicitly "trips
and favourites"**; collections are not mentioned, and are left as local-only, unmigrated,
same as the brief's own treatment of other local-only features it doesn't name (stories
bookmarks, recently-viewed, visited/passport, membership itself). This is a deliberate
scope decision, called out here rather than silently done.

## 3. Existing storage keys

`STORAGE_PREFIX = 'explorePakistan:v1:'` (`src/utils/storage.js`), one `localStorage` key
per state slice, all siblings of what Phase 6 needs to migrate:

| Key (after prefix) | Shape | Phase 6 relevance |
|---|---|---|
| `trips` | `Trip[]` (above) | **Migrated** |
| `favorites` | `string[]` (slugs) | **Migrated** |
| `collections` | `{id,name,destinationIds}[]` | Not migrated — out of scope, see §2 |
| `comparison`, `visited`, `recent`, `stories`, `preferences`, `packing`, `membership` | various | Not migrated — unrelated to trips/favourites |

`storage.read`/`storage.write` (`src/utils/storage.js`) validate on read (a corrupted or
shape-mismatched value silently falls back to the default, never thrown) and silently
no-op on write failure (quota exceeded / storage blocked) — `usePersistentState`
(`src/hooks/usePersistentState.js`) is a thin `useState` + `useEffect` wrapper over this.

## 4. Existing migration risks

- **No stable id survives a naive re-import.** `trip.id`/`day.id`/`stop.id` are client-
  generated and carry no server meaning; importing the same local trip twice with a fresh
  `uid()` each time would create two indistinguishable server trips with nothing to
  dedupe on unless Phase 6 introduces its own stable identifier for the *source* local
  record (the brief anticipates this — see §11 of the brief, "sourceLocalId").
- **`destinationId`/`packageId` are already slugs**, which is good news: they map directly
  onto `Destination.slug`/`Package.slug` with no translation table needed — but a slug
  that no longer resolves (destination removed/unpublished since the trip was last opened)
  must be handled explicitly during import, not assumed to always resolve. The existing
  local-only `getDestination()` already treats this as routine (`known()` in `AppProvider`
  silently drops it for favourites) — import should be at least that forgiving, but also
  report what it dropped (the brief requires this, §11.12).
- **No ownership concept exists today** — a `Trip`/favourite in `localStorage` belongs to
  "this browser", not any account. The old fake `profile.signedIn` flag (already replaced
  in Phase 5) must **not** be treated as evidence of identity for migration purposes —
  explicit in the brief, and consistent with Phase 5's own "no silent trust migration"
  rule for the old fake auth.
- **Package quantity/costs reference live data** (`getPackage(p.packageId)`,
  `tripBudget()`) — a trip's stored budget *inputs* (`costs`, `packages`) are preserved
  as-is on import, but the *computed* total is always re-derived from current package
  prices at render time, never stored as a frozen number. Phase 6's server-side trip
  model should follow the same pattern (store inputs, not a frozen computed total) unless
  a specific reason emerges to snapshot it.
- **No drag-and-drop exists.** The brief's phase text assumes one ("existing drag-and-drop
  implementation", "drag-and-drop changes persist" in the acceptance criteria). Reordering
  days and stops is implemented with **up/down icon buttons** (`moveStop`/`setDays` +
  `moveItem()` in `TripEditor`, `src/main.jsx`) and a day-reassignment `<select>` for
  moving a stop to a different day — there is no pointer-drag reordering anywhere in this
  codebase. Phase 6 preserves this exact UI (per the brief's own "preserve the existing
  interface" instruction) rather than inventing new drag-and-drop interactions that would
  be a frontend redesign, which the brief explicitly says this is not. "Persisting
  reorder changes" is satisfied by persisting what moveStop/setDays already produce.

## 5. Existing user interaction flows

From `TripList`/`TripEditor`/`AddStopDialog`/`TripPickerDialog`/`SavedPage`
(`src/main.jsx`):

- **Create**: a short form (name, starting city) on `/plan`, or the trip-picker dialog
  triggered by "Add to trip" on any destination card/page (`requestAddToTrip`), or the
  concierge's auto-drafted itinerary.
- **List**: `/plan` shows every trip as a card (thumbnails, day count, stop names,
  estimated total).
- **Edit**: `/plan/:tripId` — inline-editable name/details, per-day stop list with
  up/down reorder, move-to-another-day, remove, and a free-text note per stop; add/remove
  whole days; a budget panel (manual cost inputs + optional sourced package line items)
  that live-recomputes via `tripBudget()`; a read-only map (`MapPanel`) and a Google Maps
  "route" link; a dedicated print view (`TripPrintView`, rendered off-screen, shown only
  via `window.print()`'s print stylesheet).
- **Duplicate**: deep-clones a trip with fresh day/stop ids and a "(copy)" suffixed name.
- **Delete**: a confirm dialog, then removed from the array.
- **Favourite**: a heart toggle on destination cards/pages; shown in aggregate on
  `/saved` and reflected back on every card via `favorites.includes(id)`.
- **Plan limits**: `createTrip`/`createCollection` block (with a toast pointing at
  `/membership`) once the current (local, unauthenticated) membership tier's limit is hit
  — Explorer: 3 trips; Plus/Trailblazer: unlimited. **Favourites have no limit at any
  tier.** Since membership itself remains a local-only simulation (Phase 5 did not make it
  real, and Phase 6's brief doesn't ask to), the trip-count limit stays a **frontend-only,
  non-security UX nicety** in Phase 6 too — the server does not enforce it, and nothing
  about trip ownership/security depends on it. This is called out explicitly rather than
  either silently dropping the limit or pretending it needed server enforcement.

## 6. Proposed database mappings

| Local concept | Server field |
|---|---|
| `trip.id` (client uid) | Dropped. Mongo `_id` becomes the real identifier; see §11 migration plan for the de-dupe key instead. |
| `trip.name` | `Trip.title` (brief calls it "title"; existing UI label stays "trip name", only the field name changes) |
| `trip.startCity`, `startDate`, `season`, `groupSize`, `budgetTarget`, `style`, `interests`, `notes` | kept verbatim as `Trip` fields |
| `trip.days[].id/notes`, `.stops[].id/destinationId/note` | `Trip.days[]` subdocuments; `stops[].destination` becomes `{ destinationId: ObjectId ref Destination, slug, name }` (ObjectId for a real reference + a denormalized slug/name snapshot so a later unpublish/edit doesn't break historical display — see brief §4) |
| `trip.costs`, `trip.packages[]` | kept verbatim as `Trip` fields (`packages[].packageId` stays a slug — packages aren't being migrated to ObjectId refs, since nothing about Phase 6 asks for that and the existing `getPackage(slug)` lookup already works against the live API) |
| `trip.createdAt` | `Trip.createdAt` (Mongoose `timestamps`) |
| `favorites` array entry (a slug) | `Favorite { userId, destinationId: ObjectId, destinationSlug }` document, unique on `{ userId, destinationId }` |

## 7. What Phase 6 will *not* touch

Collections, comparison, visited/passport, recently-viewed, story bookmarks, packing
list, and the local-only membership simulation — none of these are named in the Phase 6
brief, all remain exactly as they are today (local-only, `usePersistentState`), and none
of this phase's changes alter their behavior.
