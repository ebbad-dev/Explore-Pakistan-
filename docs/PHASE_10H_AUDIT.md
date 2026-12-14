# Phase 10H-A — Google Maps Integration Audit (Read-Only)

Status: **audit only**. No source, configuration, dependency, Google Cloud,
Netlify, or deployment change was made. The only filesystem change in this
phase is this document.

## 1. Executive summary

The interactive Google Map is implemented with the **Maps JavaScript API**
only (loaded via a hand-written `<script>` tag, not a React wrapper library).
This implementation is **unchanged since this repository's very first
commit** (`4f2455e`, "Baseline: frontend-only Explore Pakistan before MERN
transformation") — git blame on every line of the loader, hook, panel and
fallback components points to that one commit. The same implementation,
functionally identical down to the fallback copy, already existed on the
project's previous GitHub history before this repository's current history
began (verified by inspecting that history's `src/main.jsx` directly — see
§10).

**There has been no source-code regression in this map feature, in this
repository's own history.** The map's "unavailable" state is driven entirely
by one runtime condition in `useGoogleMaps()`: either `VITE_GOOGLE_MAPS_API_KEY`
was empty at build time (`state = 'unavailable'`, the fallback shown
immediately, no load attempt ever made), or the key was present but the
Google-side script load/auth failed (`state = 'error'`). Distinguishing which
of these is actually happening on the deployed site, and why, requires
browser/network access to the live deployment and/or Google Cloud Console
access — neither of which was available in this session (see §8 and §17).
This is a long-standing, previously-documented limitation of this project's
audit process, not new to this phase: `docs/PROJECT_AUDIT.md` and
`docs/IMPLEMENTATION_PROGRESS.md` already noted, as early as Phase 0/4, that
"no browser-automation tool is available in this environment" and that Google
Maps rendering has never been manually verified in-browser for this project.

The most likely cause, based on everything inspectable from source, is a
**build-time environment variable gap**: Vite bakes `import.meta.env.VITE_*`
values into the production bundle at build time, and `VITE_GOOGLE_MAPS_API_KEY`
is never committed (by design — `.gitignore` excludes `.env.local`) and is not
set anywhere in `netlify.toml`. Unless it has been entered separately in the
Netlify site's own dashboard environment-variable settings (not visible from
this repository), the deployed build would have no key at all, which the code
handles exactly as "unavailable," matching the reported symptom. This is
**inferred**, not confirmed — confirming it requires Netlify dashboard access
(§5, §17).

## 2. Current map architecture

Everything lives in `src/main.jsx` (no separate map component file; this
project keeps its frontend in one source file by design — see
`docs/PROJECT_AUDIT.md`). There is no third-party Google Maps React wrapper
(no `@react-google-maps/api`, no `useJsApiLoader`, no `LoadScript`,
confirmed absent from `package.json`). The implementation is:

- `MAPS_KEY` (line 31) — reads `import.meta.env.VITE_GOOGLE_MAPS_API_KEY`,
  defaulting to `''`.
- `loadGoogleMaps(key)` (lines 2890–2913) — a module-level singleton loader.
  Injects one `<script>` tag pointing at
  `https://maps.googleapis.com/maps/api/js?key=...&v=weekly&callback=...`,
  with a 12-second timeout and Google's own `window.gm_authFailure` global
  hook (fired by Google's script when the key is invalid/unauthorized for
  the calling origin).
- `useGoogleMaps()` (lines 2915–2929) — a hook returning one of four states:
  `'unavailable'` (no key at all, checked synchronously, no load attempted),
  `'loading'`, `'ready'`, or `'error'` (timeout, network failure, or auth
  failure).
- `MapFallback` (lines 2941–2966) — rendered for every state except
  `'ready'`. Shows a loading message while `'loading'`, or a real destination
  list with "Open in Google Maps" and "Directions" links (built from
  `mapsSearchUrl`/`mapsDirectionsUrl`, below) for `'unavailable'`/`'error'`.
- `MapPanel` (lines 2969+) — when `state === 'ready'`, mounts a real
  `google.maps.Map`, places `google.maps.Marker`s for each destination
  (circle icon, optional numbered label for an ordered itinerary), fits
  bounds to all markers, and re-centers/re-styles on selection. Markers and
  their listeners are cleaned up in the matching `useEffect` cleanup
  function. Otherwise renders `MapFallback`.
- Keyless external link helpers, in `src/utils/domain.js` (lines 37–44):
  `mapsSearchUrl`, `mapsDirectionsUrl`, `mapsRouteUrl` — build plain
  `google.com/maps/...?api=1...` URLs. These need no API key and work
  regardless of the interactive map's state; they are what "You can click
  the link to view the locations" refers to.

*(Verified from source.)*

## 3. Exact map-related source files

| File | Role |
| --- | --- |
| `src/main.jsx` | `MAPS_KEY`, `loadGoogleMaps`, `useGoogleMaps`, `MAP_STYLES`, `MapFallback`, `MapPanel`, and every call site (Explore/map page, destination detail page, trip planner day view, FAQ copy) |
| `src/utils/domain.js` | `mapsSearchUrl`, `mapsDirectionsUrl`, `mapsRouteUrl`, `haversineKm` (straight-line distance, used for concierge travel-day logic — unrelated to the map UI) |
| `src/data/content.js` | One FAQ entry mentioning the map/list fallback (copy only, no logic) |
| `src/style.css` | `.map-panel`, `.map-panel__canvas`, `.map-fallback*` layout/sizing rules |
| `.env.example` | `VITE_GOOGLE_MAPS_API_KEY` (blank placeholder) |
| `vite.config.js` | No map-specific configuration (plain `base: './'`, React plugin, chunk-size limit) |
| `netlify.toml` | Build command/publish dir, SPA redirect, security headers — **no environment variables set here** |
| `README.md` | Setup instructions for the Maps key (Google Cloud project, billing, API enablement, key restriction) |

No backend file references Google Maps in any way — confirmed by a
repository-wide search of `server/src`. The AI concierge (Phase 10A–10G) is
fully separate, as the brief states; it does not call any Maps API and has
no shared code path with this feature.

*(Verified from source.)*

## 4. Current provider and APIs

- **Interactive/embedded map**: Google **Maps JavaScript API**, loaded
  directly via `<script src="https://maps.googleapis.com/maps/api/js?...">`
  — not the Maps Embed API (no `<iframe src="https://www.google.com/maps/embed...">`
  exists anywhere in the source), and not a static Static Maps image.
- **External directions/location links**: plain `google.com/maps` web URLs
  built by `mapsSearchUrl`/`mapsDirectionsUrl`/`mapsRouteUrl` — these need no
  API key and are a completely separate mechanism from the embedded map.
  **A working external link proves nothing about the JavaScript API key or
  loader**, per the brief's own caution — confirmed true here, since the two
  code paths share no logic.
- **Markers**: `google.maps.Marker`, part of the Maps JavaScript API — no
  separate API.
- **Route rendering**: none exists. There is no `DirectionsService`,
  `DirectionsRenderer`, polyline, or any other route-geometry code anywhere
  in the source (confirmed by search) — the only "route" the UI currently
  offers is the external `mapsRouteUrl()` link, which simply hands an ordered
  waypoint list to Google's own web UI; nothing is rendered on the embedded
  map itself.
- **The unavailable-message fallback**: `MapFallback`, rendered by
  `MapPanel` whenever `useGoogleMaps()`'s returned `state !== 'ready'`.

One note on wording: the brief quotes the message as *"Interactive map is not
available. You can click the link to view the locations."* The actual source
text is *"The interactive map isn't available right now."* plus *"Every place
below still opens directly in Google Maps, with directions from where you
are."* — the same meaning, different exact wording. No second implementation
or duplicate fallback string was found anywhere in the repository; this is
almost certainly the same message, paraphrased. *(Verified from source for
the actual text; the brief's exact phrasing could not be located verbatim.)*

*(Verified from source.)*

## 5. Environment-variable audit

| Variable | Where read | Prefix correct? | Fallback/missing behavior |
| --- | --- | --- | --- |
| `VITE_GOOGLE_MAPS_API_KEY` | `import.meta.env.VITE_GOOGLE_MAPS_API_KEY`, `src/main.jsx` line 31 | Yes — `VITE_` prefix is required by Vite to expose a variable to client code, and this follows that rule correctly | `|| ''` — an empty string, never `undefined`, so `!MAPS_KEY` reliably detects "not configured" |

Findings:

- The key is read **once**, into a module-level `const`, at module
  evaluation time (effectively build time, since Vite inlines
  `import.meta.env.*` into the bundle). It is **not** re-read dynamically at
  runtime and cannot be changed without a rebuild.
- There is an explicit missing-key branch: `useGoogleMaps()`'s initial state
  is computed as `'unavailable'` when `!MAPS_KEY`, and in that case the
  `useEffect` that would call `loadGoogleMaps` returns immediately without
  attempting anything (only a `console.info` in dev mode). This is a
  deliberate, honest "not configured" state, not a disguised error.
- Local development: the key is expected in `.env.local` (git-ignored, per
  `.gitignore`), copied from the root `.env.example`. **Verified from
  source**: whether a working `.env.local` currently exists on any
  particular developer's machine cannot be determined from the repository.
- Production/Netlify: `netlify.toml` defines the build command and publish
  directory only — it does **not** declare or set `VITE_GOOGLE_MAPS_API_KEY`
  anywhere. For a Vite app, this variable must be present in the **build
  environment** (i.e., set as an environment variable in Netlify's own site
  settings/dashboard, or an equivalent CI step) *before* `npm run build`
  runs on the host — a value that only exists in a local `.env.local` never
  reaches a Netlify build unless separately configured there. **This
  repository cannot show whether that dashboard configuration exists or is
  current** — that requires Netlify dashboard access, which this audit did
  not have.
- No mismatch was found between the variable name the code reads and the
  variable name documented in `.env.example`/`README.md` — they agree
  exactly (`VITE_GOOGLE_MAPS_API_KEY`).

*(Verified from source, except the live Netlify dashboard state, which is
explicitly flagged as unverifiable here and requires user action — see §17.)*

## 6. API key configuration findings (no secret disclosure)

No key value, partial key, or key-bearing URL was printed or inspected beyond
confirming the variable name and that it defaults to an empty string in
source. This audit cannot and does not state whether a key is currently
configured in Netlify, whether it is valid, or what its HTTP-referrer/API
restrictions are — all of that lives outside this repository, in Google
Cloud Console and the Netlify dashboard.

## 7. Google Cloud requirements

The source code calls exactly one Google Maps capability set:

| API | Needed? | Why |
| --- | --- | --- |
| **Maps JavaScript API** | **Yes — required** | `loadGoogleMaps` loads `maps/api/js` directly; `MapPanel` constructs `google.maps.Map`, `google.maps.Marker`, `google.maps.LatLngBounds`, `google.maps.SymbolPath.CIRCLE`, and calls `google.maps.event.clearInstanceListeners`. All of this is part of the Maps JavaScript API and nothing else. |
| Places API | **No** | No `google.maps.places.*` symbol, `Autocomplete`, or `PlacesService` call exists anywhere in the source. |
| Directions API | **No** | No `DirectionsService`/`DirectionsRenderer` call exists. The "route" feature is only an external link (§4), which needs no API at all. |
| Routes API | **No** | Same as above — not called. |
| Geocoding API | **No** | Every destination already stores its own `{lat, lng}` (§9) — the code never converts an address to coordinates at runtime. |
| Maps Embed API | **No** | No `<iframe>`-based embed exists; the JavaScript API is used directly. |

**This audit does not state that the Maps JavaScript API is currently
enabled, or that billing is active, for the project's Google Cloud project**
— that can only be confirmed by someone with access to that Google Cloud
Console, which this session does not have. Per official Google Maps Platform
documentation, every Maps Platform API requires an active billing account on
the Cloud project regardless of free-tier usage, and `gm_authFailure` (the
exact hook this code already listens for) is Google's documented callback for
an invalid key, a key restricted against the calling origin, a key whose
required API isn't enabled, or a project with billing not enabled — the code
cannot distinguish *which* of these it is from the callback alone, and
neither can this audit without Console access or a live network trace (§8).

*(Verified from source: which APIs the code calls. Inferred: the general
behavior of `gm_authFailure`, from Google's public documentation. Requires
Google Cloud Console access: whether the API is enabled and billing is
active today.)*

## 8. Runtime/browser findings

**No authorized browser environment was available in this session.** No
browser automation or live-site access tool was provided to this audit, and
per the task's strict read-only rules, no live request to the deployed site
or to `maps.googleapis.com` was attempted. This matches a limitation this
project's own documentation has flagged since early phases (`docs/
PROJECT_AUDIT.md` §10, `docs/IMPLEMENTATION_PROGRESS.md`'s Task D/E notes):
Google Maps rendering has never been verified in an actual browser for this
project, in any phase prior to this one either.

**No runtime error is claimed here because none was observed.** The
conclusions above are entirely source-code-based.

### Manual verification steps (for the user to run)

1. Open the deployed site, navigate to `/map` or a destination detail page.
2. Open DevTools → **Console**. Look specifically for:
   - `Set VITE_GOOGLE_MAPS_API_KEY in .env.local to enable the interactive
     map.` — appears only in a **dev** build (`import.meta.env.DEV`), so it
     will **not** appear on the production Netlify build even if the key is
     missing there; its absence in production does not mean the key is
     configured.
   - Any message from Google itself (commonly prefixed `Google Maps
     JavaScript API` ...), which usually names the exact problem: `InvalidKey`,
     `RefererNotAllowedMapError`, `ApiNotActivatedMapError`,
     `BillingNotEnabledMapError`, or similar — these map directly to "key
     missing/wrong," "HTTP referrer restriction doesn't include this
     domain," "Maps JavaScript API not enabled," and "billing not enabled,"
     respectively.
3. Open DevTools → **Network**, filter for `maps.googleapis.com`. Check:
   - Whether a request to `maps/api/js` is made **at all**. If not, the key
     was empty at build time (`state` was `'unavailable'` from the start,
     matching §1's leading hypothesis) — the problem is pre-request, not a
     failed request.
   - If a request **is** made, its HTTP status and response body (without
     sharing the full URL, which contains the key) — a `200` with a JS
     payload that still calls `gm_authFailure` indicates a key/restriction/
     billing problem on the Google Cloud side, not a network failure.
4. Confirm whether the Netlify site's environment variables (Site settings →
   Environment variables) include `VITE_GOOGLE_MAPS_API_KEY`, and whether the
   most recent deploy was built *after* that variable was last set (an older
   deploy's bundle would not pick up a variable added afterward without a
   rebuild).

## 9. Exact unavailable-map fallback condition

```js
const [state, setState] = useState(() =>
  !MAPS_KEY ? 'unavailable'
  : mapsAuthFailed ? 'error'
  : window.google?.maps?.Map ? 'ready'
  : 'loading'
);
```

`MapPanel` renders `MapFallback` whenever `state !== 'ready'`. So the
fallback is shown for all three of: no key configured, a key that failed to
authenticate/load, or (briefly, before resolving) still loading. There is no
other code path that can trigger this message.

## 10. Regression investigation and relevant commits

- `git blame` on every line of `MAPS_KEY`, `loadGoogleMaps`, `useGoogleMaps`,
  `MapFallback`, and `MapPanel` in the current `src/main.jsx` attributes all
  of them to **`4f2455e`** — *"Baseline: frontend-only Explore Pakistan
  before MERN transformation,"* this repository's root commit. No commit
  since has touched this code.
- For comparison, this project's GitHub remote previously held a separate,
  unrelated-history `main` branch (pre-existing before this session's Git
  finalization task; see that task's own report for how it was handled).
  Inspecting that history's `src/main.jsx` directly (while it was still
  fetched, before being superseded) showed the **same** loader, hook, panel,
  and fallback copy, functionally identical to today's. This strongly
  suggests the map feature was never actually working differently at any
  point in either history available to this audit — i.e., **no evidence of
  a source-code regression was found**, in either history.
- No dependency change is implicated: the Maps JavaScript API is loaded by a
  hand-written `<script>` tag, not an npm package, so no `package.json`/
  lockfile change could have caused this.
- No CSS regression was found: `.map-panel` has `min-height: 640px` (340px
  for the "short" trip-planner variant) with `.map-panel__canvas {
  position: absolute; inset: 0 }`, so the map container is never
  zero-height.
- No CSP (Content-Security-Policy) header or `<meta>` tag exists anywhere in
  `index.html` or `netlify.toml` that would block a script load from
  `maps.googleapis.com`.
- **Conclusion**: nothing inspectable in this repository's history shows the
  map ever behaving differently than it does today. The most plausible
  explanation remains an environment/configuration gap outside the
  repository (§1, §5), not a code regression within it. This is the
  strongest claim the available evidence supports — it is not a certainty,
  since the actual Netlify/Google Cloud configuration remains unverified.

*(Verified from source via `git blame`/history inspection. The "no evidence
of regression" conclusion is an inference from that evidence, not a proof
that misconfiguration is the cause — only that a code regression is
unlikely.)*

## 11. Coordinate/data-quality assessment

- Every destination carries exactly one coordinate pair:
  `coordinates.lat`/`coordinates.lng` on the backend `Destination` model
  (required fields, validated `-90..90`/`-180..180` — see
  `server/src/modules/destinations/destination.model.js`), surfaced to the
  frontend as `coords: { lat, lng }` by `normalizeDestination()`
  (`src/services/api/normalize.js`). This is real, per-destination source
  data (seeded from the original frontend's own `DESTINATIONS` array, not
  invented for this audit).
- There is **no** separate "canonical map center" distinct from this single
  coordinate, no multiple points per destination, no attraction-level
  coordinates, and no stored route/polyline geometry anywhere in the schema
  or source. Every destination is a single point.
- No malformed, duplicated, or missing coordinate was found in the schema
  validation (`required: true`, range-checked) — whether every **seeded**
  document actually has distinct, correct real-world coordinates was not
  re-verified against an external source in this audit (that would require
  querying the live database, which this read-only audit did not attempt).
- Sufficiency for each capability:
  - **Destination markers**: sufficient — one point per destination is
    exactly what `MapPanel` already uses.
  - **Multiple destinations / bounds fitting**: sufficient — `MapPanel`
    already calls `LatLngBounds.extend()` per destination and `fitBounds()`.
  - **Multi-stop itineraries (ordered)**: sufficient for ordered *markers*
    (numbered labels) — `MapPanel`'s `ordered` prop already supports this,
    used by the trip planner.
  - **Route polylines (real road geometry)**: **not sufficient** — no road
    geometry exists in this project's data or dependencies. Drawing a line
    between coordinate points would be a straight-line geographic
    connection, not a road route, and must never be presented as one (per
    the brief's own instruction).
  - **Nearby attractions**: **not sufficient** — no attraction-level data
    exists at all; this would require either new source data or a live
    Places API lookup (a new, currently-unused API and a new cost center).

*(Verified from source for the schema/data shape. Not independently
re-verified against external real-world coordinates.)*

## 12. Existing functionality

- Keyless external "Open in Google Maps" and "Directions" links everywhere a
  destination is shown (list fallback, destination cards, destination detail
  page, trip planner).
- A keyless "Route in Google Maps" link for an ordered multi-stop trip
  (external, opens Google's own UI with the stops as waypoints).
- When a key is configured and loads successfully: a real interactive map
  with per-destination markers, click-to-select, bounds auto-fit, a "Fit
  all" control, basic custom styling (desaturated terrain palette, POI/
  transit labels hidden), and ordered numbered markers for itinerary/trip
  views.
- An honest, real (non-fake) list fallback whenever the map cannot load,
  including a distinct "still loading" message vs. a final "not available"
  message.

## 13. Missing functionality

- No real route/polyline rendering on the embedded map (only an external
  link).
- No marker clustering (not currently needed at this destination-count
  scale, but would matter if the catalogue grows).
- No destination-preview popup/info-window on marker click — today a click
  only selects the destination and updates a separate preview panel already
  on the page, not a Maps `InfoWindow`.
- No terrain/satellite layer toggle.
- No mobile-specific map affordances (full-screen toggle, bottom-sheet
  preview) beyond what Bootstrap's responsive layout already provides.
- No integration between the Phase 10E AI-generated structured itinerary and
  the map (the concierge's itinerary and the trip planner's map are
  currently unconnected features).
- No automated test exists for any of this (§14).

## 14. Proposed interactive-map restoration

(Proposed — not implemented in this audit.)

1. Confirm, via the manual steps in §8, which exact condition is firing in
   production (`'unavailable'` vs `'error'`, and if `'error'`, which Google
   error code).
2. If the key is simply missing from Netlify's build environment: set
   `VITE_GOOGLE_MAPS_API_KEY` in the Netlify site's environment variables and
   trigger a rebuild — a configuration change, not a code change.
3. If the key is present but failing: check, in Google Cloud Console (user
   action required), that the Maps JavaScript API is enabled, billing is
   active, and the key's HTTP-referrer restriction includes the exact
   deployed domain(s) — including both a custom domain and Netlify's own
   `*.netlify.app` preview domain if previews are used.
4. No source-code fix is currently known to be needed — the existing loader/
   fallback logic already behaves correctly for every condition it can
   detect; restoring the map is expected to be a configuration fix, pending
   confirmation from step 1.
5. Preserve every existing external link and the fallback list exactly as
   today — they already work independently of the embedded map's state.

## 15. Proposed map visual enhancement

(Proposed — not implemented in this audit.)

- Keep the existing desaturated custom `MAP_STYLES`; consider a distinct,
  slightly more saturated terrain treatment specifically for mountainous
  regions (Gilgit-Baltistan/KPK destinations) to make elevation legible,
  using Maps JavaScript API style rules only (no new API, no extra cost).
- Add a per-marker `InfoWindow` (Maps JavaScript API, already-enabled
  capability) showing the destination's name, region, and a link to its
  detail page, instead of relying solely on a separate preview panel.
- Add a lightweight marker-clustering library only if/when the destination
  count grows enough to visually crowd the map at the default zoom (not
  currently justified at today's catalogue size — see §16 on avoiding
  unjustified additions).
- Offer a map-type control (roadmap/terrain toggle) — supported natively by
  the Maps JavaScript API already loaded, no new API.

## 16. Proposed itinerary-route integration

(Proposed — not implemented in this audit.)

- Feed `itinerary.destinationSlugs` / `itinerary.days[].stops[]` from a
  Phase 10E structured concierge response into `MapPanel`'s existing
  `destinations`/`ordered` props — the data shape (slug → resolvable
  destination → `coords`) already matches what `MapPanel` expects; this is
  primarily a wiring change, not a new map capability.
- Show the itinerary's `origin` (when it resolves to one of the known
  `travelCities.js` cities — Phase 10E) as a distinct starting marker, order
  destination markers by `dayNumber`, and draw a **straight-line** polyline
  between them only if explicitly labeled as a straight-line geographic
  connection, never as a road route — consistent with the concierge's own
  existing "never state a travel time as fact" rule (Phase 10E/10G).
- Do not call the Directions API to produce a "real" route unless/until a
  dedicated phase explicitly scopes and approves that additional API and its
  cost (§18) — straight-line connections, clearly labeled, are sufficient
  for an honest "day-by-day shape" visualization without it.

## 17. Mobile UX recommendations

(Proposed — not implemented in this audit.)

- `.map-panel`'s `min-height: 640px` (340px for the "short" variant) should
  be re-checked on small viewports — a fixed 640px map can push a lot of
  content below the fold on a phone; consider a smaller `min-height` under a
  mobile breakpoint.
- Consider a full-screen map toggle for mobile (the Maps JavaScript API
  already exposes `fullscreenControl: true`, already set in this code — this
  may already partly work and should be checked in the manual browser pass,
  §8).
- Consider swapping the side-by-side map/preview layout for a bottom-sheet
  preview on narrow viewports, consistent with the rest of this project's
  existing mobile patterns (not inspected in detail in this audit — would
  need its own design pass).

## 18. API cost considerations

- Only the **Maps JavaScript API** is currently used, and every proposed
  enhancement in §15/§16 above (styling, `InfoWindow`, map-type control,
  straight-line connections) stays within that one, already-necessary API —
  none of them requires enabling a new billed API.
- The loader (`loadGoogleMaps`) is already a module-level singleton — the
  script is injected once per page load regardless of how many times
  `MapPanel` re-renders or mounts across navigation, so no redundant script-
  tag/script-load cost exists today.
- There is no geocoding anywhere in the code — every destination's
  coordinate is stored data, read once from the database, never computed by
  calling Google at runtime. This removes an entire category of potential
  per-page-load API cost.
- A real Directions/Routes API integration (§16, explicitly deferred) would
  be the one proposed feature with a new, metered cost; it is not
  recommended without a dedicated phase that explicitly scopes, approves,
  and budgets for it.
- The external `mapsSearchUrl`/`mapsDirectionsUrl`/`mapsRouteUrl` links
  remain the zero-cost way to offer "find this place"/"directions"/"route
  through these stops" — they already cover a meaningful share of what a
  visitor actually needs without any API key or billed request at all.

## 19. Security considerations

- A Maps JavaScript API key is **inherently browser-visible** (it ships in
  the built JS bundle) — this is normal for this API, not a flaw, but it
  means the key's protection is entirely its own HTTP-referrer + API
  restriction in Google Cloud Console, not secrecy. The existing README
  already documents this correctly.
- No backend involvement exists or is proposed for the map — there is no
  server-side proxy to protect a key behind, and introducing one is not
  justified by anything found in this audit (would add latency/complexity
  for a key type that doesn't benefit from server-side hiding the way a
  server-only secret would).
- Nothing in the proposed enhancements (§15/§16) introduces a new
  credential, a new write path, or any new way for user input to reach
  Google's APIs (no free-text address → Geocoding call is proposed) — the
  attack surface does not grow.

## 20. Required configuration changes, if any

None were made, and none are recommended to be made automatically. If the
root cause is confirmed to be a missing Netlify environment variable (§1,
§14), the required change is: add `VITE_GOOGLE_MAPS_API_KEY` to the Netlify
site's environment variables and redeploy — a configuration action for the
user to perform, not something this audit can or should do itself.

## 21. Recommended implementation milestones

As proposed in the brief, adjusted only by making 10H-B's scope conditional
on the manual diagnosis in §8:

- **10H-B** — Restore the interactive map. Likely a configuration-only fix
  (§14); keep this milestone's scope open to a small, justified source
  change only if the manual browser pass in §8 reveals one (e.g. a genuinely
  stale `gm_authFailure` state that isn't clearing on key rotation — not
  currently evidenced, but should not be ruled out until checked live).
- **10H-C** — Visual/interaction upgrade (§15): styling refinement,
  `InfoWindow`, map-type control, mobile sizing (§17).
- **10H-D** — Itinerary/route integration (§16): wire Phase 10E structured
  itineraries into `MapPanel`, straight-line connections only, honestly
  labeled.
- **10H-E** — Verification and documentation: the focused tests in §22, a
  manual browser QA pass, and updated setup documentation reflecting
  whatever the actual root cause turned out to be.

## 22. Testing plan

**Currently tested**: nothing map-specific. `routing.test.jsx` mounts `/map`
and asserts the page doesn't crash and the shared header renders — it does
not assert anything about `MapPanel`, `MapFallback`, or the key-present/
key-absent states.

**Recommended for the future implementation** (not written in this audit):

- *Unit*: `mapsSearchUrl`/`mapsDirectionsUrl`/`mapsRouteUrl` already have no
  dedicated tests found — pure functions, cheap to cover with input/output
  assertions (e.g. correct `lat,lng` formatting, correct multi-waypoint
  joining).
- *Integration (RTL)*: render `MapPanel`/the `/map` page with
  `VITE_GOOGLE_MAPS_API_KEY` unset and assert the real `MapFallback` list
  renders with working `href`s — `import.meta.env` can be stubbed per-test
  the same way other Vite-env-dependent tests in this repo already do.
  Similarly, a test that simulates `gm_authFailure` firing (dispatch the
  `explore-pakistan-maps-auth` event the code already listens for) and
  asserts the fallback appears.
- *Integration (RTL)*: with `window.google` stubbed to a minimal fake (`Map`,
  `Marker`, `LatLngBounds`, `SymbolPath`, `event.clearInstanceListeners`),
  assert `MapPanel` creates one marker per destination and calls
  `fitBounds`/`setCenter` appropriately for 1 vs. many destinations.
- *Browser verification (manual, not automatable from this environment)*:
  the exact DevTools steps in §8, run against the real deployed site, after
  any configuration or code change in 10H-B.

## 23. Known unknowns and limitations

- Whether `VITE_GOOGLE_MAPS_API_KEY` is currently set in Netlify's build
  environment — **requires Netlify dashboard access**.
- Whether the Google Cloud project has the Maps JavaScript API enabled and
  billing active, and what the key's exact HTTP-referrer restrictions are —
  **requires Google Cloud Console access**.
- The exact Google error code/console message the live site currently shows
  — **requires a live browser/DevTools pass against the deployed site**,
  which this session could not perform.
- Whether every seeded destination's coordinate is actually correct for the
  real-world place it names — not independently re-verified here.
- The brief's quoted fallback text does not match the source text verbatim
  (§4) — treated as the same message, paraphrased, but not certain.

---

## Final report (per brief §15)

1. **Git branch and HEAD**: `master`, HEAD `2a2619d` at the start of this
   audit (one commit ahead of the brief's expected `403387e` — that
   difference is fully accounted for by two explicitly user-directed tasks
   completed earlier in this session: a Git-history finalization/push task,
   and a README rewrite task, both already reported to the user separately;
   neither touched any map-related file).
2. **Working-tree state before and after**: clean except the two
   deliberately-untracked audit documents (`docs/PHASE_9_AUDIT.md`,
   `docs/PHASE_10_AUDIT.md`) — before and after. The only filesystem change
   made is the creation of this file, `docs/PHASE_10H_AUDIT.md`.
3. **Files inspected**: `src/main.jsx` (Maps sections), `src/utils/domain.js`,
   `src/data/content.js`, `src/style.css` (`.map-*` rules), `.env.example`,
   `vite.config.js`, `netlify.toml`, `index.html`, `README.md`,
   `server/src/modules/destinations/destination.model.js`,
   `src/services/api/normalize.js`, `src/routing.test.jsx`,
   `src/data/content.test.js`, `docs/PROJECT_AUDIT.md`,
   `docs/IMPLEMENTATION_PROGRESS.md`, `docs/PHASE_6_AUDIT.md`, plus the
   relevant portion of the project's previous (now-superseded) GitHub
   history for comparison, and `git blame`/`git log` on every map-related
   line.
4. **Files created**: `docs/PHASE_10H_AUDIT.md` only.
5. **Current map provider**: Google Maps JavaScript API, loaded directly via
   `<script>`, no React wrapper library.
6. **Actual API integrations**: Maps JavaScript API only (`Map`, `Marker`,
   `LatLngBounds`, `SymbolPath`). No Places, Directions, Routes, Geocoding,
   or Embed API calls exist in the source.
7. **Exact reason the interactive map is unavailable**: not fully
   established — narrowed to "`VITE_GOOGLE_MAPS_API_KEY` missing at build
   time" or "key present but failing Google-side auth/enablement/billing/
   referrer check," with the former judged more likely from available
   evidence (§1), but not confirmed without Netlify/Google Cloud Console
   access or a live browser check.
8. **API key/environment configuration findings**: variable name, read
   mechanism, and missing-value fallback are all correct in source (§5); the
   actual configured value in Netlify's build environment could not be
   verified from this repository.
9. **Browser console/network findings**: none available — no authorized
   browser environment existed in this session (§8). Manual DevTools steps
   were provided instead.
10. **Relevant Git regression findings**: none — the entire map
    implementation is unchanged since this repository's root commit, and was
    already functionally identical in the project's previous GitHub history
    (§10).
11. **Coordinate data quality**: every destination has one validated,
    required `{lat, lng}` pair; sufficient for markers and bounds-fitting,
    not sufficient for real route polylines or attraction-level detail
    (§11).
12. **Current capabilities**: see §12.
13. **Missing capabilities**: see §13.
14. **Cost-conscious enhancement recommendations**: see §15/§16/§18 — no new
    billed API is needed for any of the proposed visual/itinerary
    enhancements; only a future real-route feature would need one, and that
    is explicitly deferred pending its own scoping.
15. **Recommended implementation sequence**: 10H-B (restore, likely config-
    only) → 10H-C (visual/interaction) → 10H-D (itinerary/route
    integration) → 10H-E (testing/documentation) — see §21.
16. **Required user actions in Google Cloud Console/Netlify, if any**:
    confirm/set `VITE_GOOGLE_MAPS_API_KEY` in Netlify's environment
    variables and rebuild; confirm the Maps JavaScript API is enabled,
    billing is active, and the key's HTTP-referrer restriction covers the
    actual deployed domain(s) in Google Cloud Console. Neither was done by
    this audit.
17. **Unresolved unknowns**: see §23.
18. **Confirmation**: no source code, CSS, environment file, dependency,
    Google Cloud setting, billing setting, API key, Netlify configuration,
    deployment, or Git history was changed during this audit. The only
    change made is the creation of this document.
