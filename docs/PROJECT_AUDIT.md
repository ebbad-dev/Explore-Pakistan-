# Explore Pakistan — Project Audit (Phase 0 Baseline)

Date: 2026-12-06
Baseline commit: `4f2455e` (git initialized this phase; no prior history existed)

This document is the factual inventory of the repository as it exists today, before any
MERN transformation work begins. Every claim below was verified against the actual source
file, not assumed from prior documentation.

> **Correction (2026-12-06, during Phase 1 extraction):** this document originally stated
> 38 destinations, based on a flawed `grep` heuristic (`^  {$` matched object-literal
> openers belonging to more than one data array in the file, not just `DESTINATIONS`).
> Extracting `DESTINATIONS` into its own module and counting its actual `id:` entries
> shows the real count is **16**. The 11-tour-package count was independently re-verified
> and is correct. All destination/package counts below have been corrected.

## 1. Repository state

- Not previously a git repository. Initialized in this phase and the current working tree
  committed verbatim as the baseline (`4f2455e`).
- Single frontend application, no `server/` directory, no backend code anywhere in the tree.
- Confirmed identical to the `ebbad-dev/Explore-Pakistan-` GitHub repo and to the live
  Netlify deployment (`https://explore-pakistans.netlify.app/`) as of this audit — see prior
  session verification (CSS bundle hash matched exactly; JS bundle differed only in minifier
  variable naming, not content).

## 2. Stack & dependencies (`package.json`)

Dependencies: `bootstrap@5.3.3`, `framer-motion@11.11.17`, `lucide-react@0.460.0`,
`react@18.3.1`, `react-dom@18.3.1`, `react-router-dom@6.28.0`.
Dev dependencies: `@vitejs/plugin-react@4.7.0`, `vite@6.4.5`.
Scripts: `dev`, `build`, `preview`. **No test script, no lint script, no backend script.**

## 3. Baseline build result

```
npm run build
✓ 1933 modules transformed
dist/index.html                  1.37 kB │ gzip:  0.74 kB
dist/assets/index-BGE07CbW.css  320.85 kB │ gzip: 48.53 kB
dist/assets/index-DdtSieSO.js   652.46 kB │ gzip: 181.99 kB
✓ built in ~7s
```
Build is clean, no warnings beyond Vite's default chunk-size note (raised to 700 kB in
`vite.config.js`). This is the baseline every later phase's build must match or improve.

## 4. Source layout (current)

```
index.html              HTML shell, #root, fonts
src/main.jsx            5,356 lines — entire app: data, logic, components, pages, routing
src/style.css           1,439 lines — custom design tokens + component styles
src/data/destination-media.json   125,655 bytes — photo metadata per destination (credits, licence, URLs)
public/images/           38 MB — destination photos (WebP), hero poster, generated images
public/audio/            212 KB — ambient nature track
public/_redirects        Netlify SPA fallback rule
netlify.toml             build command, publish dir, security headers, cache headers
vite.config.js           relative base path, react plugin, 700kB chunk warning limit
.env.example             VITE_GOOGLE_MAPS_API_KEY, VITE_CONTACT_EMAIL (both blank)
```

`vite.config.js` uses `base: './'` (relative paths) — fine for Netlify's static hosting,
and `public/_redirects` already handles client-side routing fallback.

## 5. Routes (20, all client-side via `react-router-dom`, defined at `main.jsx:5326-5345`)

| Path | Page component | Purpose |
|---|---|---|
| `/` | `HomePage` | Hero, featured destinations, schematic map, package teasers |
| `/explore` | `ExplorePage` | Filterable/sortable destination grid, URL-synced filters |
| `/destinations/:id` | `DestinationPage` | Detail page: gallery/lightbox, narration, related, packages |
| `/packages` | `PackagesPage` | Tour package list with sourced pricing |
| `/map` | `MapPage` | Google Maps integration + list fallback |
| `/plan`, `/plan/:tripId` | `PlannerPage` | Multi-day trip builder, drag reorder, budget, print |
| `/concierge` | `ConciergePage` | Rule-based chat that proposes itineraries |
| `/quiz` | `QuizPage` | "Which destination fits you" recommendation quiz |
| `/compare` | `ComparePage` | Side-by-side comparison of up to 3 destinations |
| `/saved` | `SavedPage` | Favourites + collections |
| `/stories` | `StoriesPage` | Travel journal/editorial listing |
| `/stories/:id` | `StoryPage` | Single story |
| `/toolkit` | `ToolkitPage` | Budget calculator + packing list generator |
| `/membership` | `MembershipPage` | Membership plan comparison |
| `/account` | `AccountPage` | Profile, sign in/out, preferences, journal panel |
| `/about`, `/faq`, `/contact`, `/credits` | static info pages |
| `*` | `NotFoundPage` |

## 6. Domain data (canonical arrays, all at top of `main.jsx`)

| Constant | Line | Count | Notes |
|---|---|---|---|
| `REGIONS` | 43 | 7 | GB, KP, Punjab, Sindh, Balochistan, AJK, ICT |
| `CATEGORIES` | 53 | 13 | mountains, lakes, valleys, heritage, culture, food, city, trekking, desert, coast, wildlife, road-trip, day-trip |
| `SEASONS` | 69 | 4 | |
| `BUDGETS` / `STYLES` / `COMPANIONS` / `DIFFICULTIES` / `DURATIONS` | 76–104 | small enums | used by filters, quiz, concierge |
| `CITIES` | 106 | 5 | departure cities with coords, for map routing |
| `DESTINATIONS` | 116 | **16** | full shape below |
| `TOUR_PACKAGES` | 571 | **11** | built via `ttPackage()` factory, all from Travelon Today + 2 others |
| `MEMBERSHIP_PLANS` | 622 | small | plan tiers with `discountRate` used by `memberPrice()` |
| `STORIES` | 655 | — | editorial travel-journal entries |
| `QUIZ_QUESTIONS` | 786 | — | recommendation quiz |
| `FAQ_ITEMS` | 855 | — | |
| `CURATED_ROUTES` | 875 | — | suggested multi-destination routes |

### `DESTINATIONS[n]` shape (verified from `hunza` entry, line 118):
```js
{
  id, name, region, area, coords: {lat, lng}, categories: [...], seasons: [...],
  bestMonths, durationDays: [min,max], budget, styles: [...], companions: [...],
  difficulty, hiddenGem: bool, tagline,
  overview: [paragraph, ...], highlights: [...], culture, food,
  prep: [...], relatedIds: [...]
}
```
Photos are **not** inline on the destination object — they live in
`src/data/destination-media.json`, keyed by destination id, and are resolved at
runtime via `destinationMedia(id)` (line 1463). Each entry carries author/licence
metadata (`MediaCredit` component renders it, line 1520).

### `TOUR_PACKAGES[n]` shape (via `ttPackage()` factory, line 551):
```js
{
  id, title, destinationIds: [...], operatorName, sourceUrl, sourceCheckedAt,
  pricePkr, priceBasis: 'per-person', priceQualifier: 'starting-from',
  durationLabel, durationDays: [min,max], departureContext,
  inclusions: [...], exclusions: [...], caveats: [...],
  membershipEligibility: [...], availabilityStatus: 'not-verified'
}
```
All 11 packages are sourced from Travelon Today (9), Pakistan Tour N Travel (1) and
Paramount Adventure Club (1), verified 2026-10-27, logged in `README.md`.

## 7. State & persistence

- `AppProvider` (context, line 1772) is the single shared-state root: favourites,
  collections, trips, comparison, visited, recent, profile, preferences, packing.
- `usePersistentState(key, fallback, validate)` (line 963) is the **only** persistence
  mechanism — writes to `localStorage` under `explorePakistan:v1:<key>`, wrapped in
  try/catch, validated against a predicate on read, falls back to default on any
  corruption. Confirmed keys in use: `favorites`, `collections`, `trips`, `comparison`,
  `visited`, `recent`, `profile`, `preferences`, `packing`, `stories` (story bookmarks).
- **No server, no database, no cookies, no sessions anywhere in the code.**

## 8. Authentication — confirmed fake, by design

Inspected `AuthForms` (line 4792) directly:
- "Sign in" only checks that the typed email matches `profile.email` already stored in
  this browser's `localStorage` — **it does not check any password**. Any password value
  satisfies "sign in" as long as the email matches.
- "Create profile" just writes `{signedIn:true, name, email, membership:'explorer', joinedAt}`
  to local state/`localStorage`. No server round-trip, no password storage at all (comment
  at line 4802: `// never keep the password around`).
- "Forgot password" literally tells the user "There's nothing to reset. Passwords aren't
  stored on this device."
- This is intentional and disclosed in `README.md` ("Not production authentication").
- **Implication for the MERN brief:** real registration/login/password-hash/session/reset
  flow must be built from scratch server-side; there is no legacy auth logic to preserve
  beyond the UI shell (`AuthForms`, `PasswordInput`, tab layout) which should be kept and
  rewired to call real endpoints.

## 9. Domain/business logic (pure functions, separate from components — good foundation to preserve)

| Function | Line | Purpose |
|---|---|---|
| `filterDestinations` | 1016 | region/category/season/budget/etc. filtering |
| `sortDestinations` | 1035 | sort by name/price/etc. |
| `rankDestinations` | 1100 | quiz scoring with explainable reasons |
| `calculateBudget` | 1167 | toolkit budget estimate |
| `memberPrice` | 1187 | `base − base × plan.discountRate`, only if package has eligibility |
| `tripBudget` | 1214 | sums a trip's stops |
| `buildPackingList` | 1232 | season/activity-based packing list |
| `parseConciergeMessage` | 1250 | naive NLP-ish parsing of free-text concierge input |
| `buildItinerary` | 1297 | turns destination ids + days into a day-by-day plan |
| `generateConciergeResponse` | 1319 | the concierge's main response engine (rule-based, not an LLM) |
| `haversineKm` | 997 | distance calc, used for "near you"/route ordering |

These are framework-agnostic and are the best candidates for **characterization tests**
before any refactor (brief §5 requirement) — see Phase 0 testing note below.

## 10. External integrations

- **Google Maps JavaScript API** — `loadGoogleMaps` (line 3325) injects script once,
  12s timeout, listens for `gm_authFailure`. `MapPanel` (3401) manages markers via
  `useEffect` with cleanup. `MapFallback` (3373) renders a real destination list if the
  key is absent/fails — never a fake map. Key read from `VITE_GOOGLE_MAPS_API_KEY`
  (client-exposed by design; protected only by HTTP-referrer + API restriction, per
  README's setup instructions).
- **Pexels** — hero background video, remote 4K file, loads only ≥768px viewports;
  README already flags this as needing a smaller local encode for production.
- **WhatsApp** — floating contact link using a hardcoded number (`923137813498`),
  no API, just a `wa.me` deep link.
- **Email** — `CONTACT_EMAIL` env var, defaults to `ebbadurrehman538@gmail.com`; contact
  form has no backend, presumably opens a mailto link (to be confirmed in Phase 9 when
  building the real contact pipeline).
- **No analytics, no error tracking, no payment provider.**

## 11. Known technical debt (confirmed, not assumed)

1. **Monolith**: everything in one 5,356-line file. No `components/`, `pages/`, `hooks/`,
   `services/` separation yet.
2. **No code-splitting**: all 20 routes ship in a single 652 KB JS bundle (182 KB gzip);
   `React.lazy` is not used anywhere.
3. **No tests, no lint config** — `package.json` has none; nothing to run today beyond
   `npm run build`.
4. **Auth is cosmetic** (§8) — must be fully rebuilt server-side, cannot be "migrated".
5. **38 MB of images committed to the frontend repo** — fine for current Netlify-only
   deployment, but brief §19 requires inspecting before deciding what (if anything) moves
   to Cloudinary; existing local images should be preserved as-is per the brief's explicit
   instruction not to re-upload all 38 MB unnecessarily.
6. **Hero video is a remote 4K Pexels file** — flagged in README, unresolved.
7. **Client-exposed Maps API key** — acceptable per Google's referrer-restriction model,
   but production referrer allowlist must be reconfirmed once a real backend domain exists.

## 12. What must be preserved (non-negotiable, per transformation brief §4)

- All 20 routes and their current UI/visual design.
- All 16 destinations' existing descriptive content, coordinates, categories, images.
- All 11 tour packages' sourced prices, operator links, verification dates.
- The `PriceTag` honesty behavior (always show basis; "Self-planned" when unsourced).
- The pure domain functions listed in §9 (behavior, not necessarily location in the file).
- Existing accessibility patterns (focus trap modal, labelled fields, reduced-motion, etc.)
- Existing `localStorage` namespacing convention, reused for anonymous/guest drafts only
  once real auth exists — not as the source of truth for authenticated data (brief §4.12).

## 13. Proposed migration mapping (data → MongoDB collections)

| Frontend source | → MongoDB collection | Migration note |
|---|---|---|
| `DESTINATIONS` array (16 items) | `destinations` | `id` → `slug` (already kebab-case, e.g. `hunza`); `relatedIds` become slug refs |
| `src/data/destination-media.json` | embedded in `destinations.images[]` or kept as a joined static asset list | images stay local on disk for now per brief §8/§19; only *references* go in Mongo |
| `TOUR_PACKAGES` (11 items, via `ttPackage()`) | `packages` | `destinationIds` → refs to `destinations._id`/slug; `sourceUrl`/`sourceCheckedAt`/`availabilityStatus` map directly |
| `MEMBERSHIP_PLANS` | `membershipPlans` (new, small, could stay static) | low priority — static enough to leave in frontend initially |
| `STORIES` | `stories` | add `authorId`, `publicationStatus` fields per brief §15 |
| `FAQ_ITEMS`, `CURATED_ROUTES`, enums (`REGIONS`, `CATEGORIES`, etc.) | stay as frontend constants | these are UI taxonomy, not user data — no DB need per brief §18 ("don't turn every local calculation into an API call") |
| `usePersistentState('favorites', ...)` | `favorites` collection, keyed by `userId` + `destinationId` (unique compound index) | anonymous local favourites get a one-time "import into account" migration path on first login (brief §13) |
| `usePersistentState('trips', ...)` | `trips` collection | same migration-on-login path |
| `profile` (fake auth) | `users` collection | rebuilt from scratch, not migrated — see §8 |
| N/A (doesn't exist yet) | `bookings`, `reviews`, `sessions`, `contactMessages`, `notifications`, `auditLogs` | new collections, no legacy data |

## 14. Testing status

No test runner installed. Before refactoring `rankDestinations`, `calculateBudget`,
`filterDestinations`, `memberPrice`, `buildItinerary`, and `generateConciergeResponse`
out of `main.jsx`, Phase 1 will add Vitest and characterization tests that pin down their
current input/output behavior, so the extraction can be verified as behavior-preserving.

## 15. Immediate next phase

**Phase 1** (per brief §24): add Vitest + characterization tests for the pure domain
functions above (safety net), then begin the Express backend foundation (`server/`)
and start extracting `main.jsx` into `src/components|pages|hooks|context|utils` modules
incrementally — without changing visible behavior. Both can start without any external
credentials (MongoDB Atlas URI, Cloudinary, email provider) and will be done next.

**Blocked on external decisions/credentials** (cannot proceed without you providing or
approving these — brief §27 requires never inventing secrets):
- MongoDB Atlas connection string (or: do you want a local MongoDB for dev instead?)
- Hosting choice confirmation for backend (Render assumed per brief; confirm)
- Cloudinary account (or defer entirely — existing images can stay local per §8/§19)
- Transactional email provider (e.g. Resend, SendGrid, Postmark) for verification/reset emails
- Session secret / admin bootstrap credentials (I will generate secrets, you store them;
  never committed to git)
