# Phase 10A — AI Concierge & LLM Integration: Read-Only Repository Audit

**Status: read-only audit. No application source, configuration, dependency, or
database state was changed to produce this document. This file itself is the only
write operation performed.**

---

## 1. Executive summary

The existing "AI Concierge" (`/concierge`, and the floating launcher on every public
page) is **not an LLM**. It is a **100% deterministic, client-side, regex/keyword-based
rule engine** written entirely in plain JavaScript in `src/utils/domain.js` and
rendered by components in `src/main.jsx`. There is:

- **No LLM SDK installed**, anywhere, frontend or backend.
- **No backend AI/chat endpoint** — the backend (`server/`) contains zero references to
  AI, LLM, chat, concierge, prompt, or any provider name.
- **No external HTTP call of any kind** in the concierge's request path. The entire
  "conversation" is a function call (`generateConciergeResponse`) running in the
  browser, wrapped in an artificial `setTimeout(450ms)` purely for UI pacing.
- **No conversation persistence.** Conversation state is a single `useState` in
  `AppProvider` (`src/main.jsx:451`), not wrapped in this project's existing
  `usePersistentState` hook (unlike favourites/trips/preferences) — it is lost on
  every page reload.
- **Real application data is used**, though: destination and package facts come from
  the same hydrated `DESTINATIONS`/`TOUR_PACKAGES` arrays every other page uses
  (ultimately backed by the live MongoDB `destinations`/`packages` collections, 16 and
  11 published documents respectively as of this audit). The engine never fabricates a
  destination, package, or price — it filters/ranks/reads real records.
- The product itself is already honest about this: `src/data/content.js`'s own FAQ
  entry (id `concierge`) states verbatim that it "matches what you tell it... against
  our curated destination guides and sourced package rates" and "does not check live
  weather, road status or availability" — a correct, pre-existing description of
  exactly what was found by tracing the code.

This is a genuinely solid, well-tested, honestly-scoped foundation to build a real
LLM-backed assistant *on top of* — not a prototype that needs to be thrown away. The
real backend-grounded data access, the explicit-user-approval trip-saving pattern, and
the deliberate "never invent live information" guard (`LIVE_PATTERNS`) are all patterns
Phase 10 should preserve and extend, not replace.

---

## 2. Git and repository baseline

```
git status --short   -> ?? docs/PHASE_9_AUDIT.md   (unchanged since Phase 9, still untracked)
git branch            -> master
git log -1 --oneline  -> 9d6f300 docs(reviews): finalize review system documentation and verification
```

Matches the brief's expected baseline exactly: branch `master`, HEAD `9d6f300`. Recent
history (`c3ab918` → `c7f05fb` → `9d6f300`) confirms the Phase 9 review/notification
work and its documentation/navigation-fix commits are present. No unexpected
working-tree modification was found. `docs/PHASE_9_AUDIT.md` is present, untracked,
and was not read-modified in this audit (only its existence/status was checked).

No file was staged, committed, reset, or deleted during this audit. Only
`docs/PHASE_10_AUDIT.md` (this file) was created.

---

## 3. Existing concierge feature inventory

| Surface | Location | What it is |
|---|---|---|
| Floating launcher (every public page) | `ConciergeLauncher`, `src/main.jsx:1111` | A tucked/untucked floating button that opens a compact `ConciergeChat` in a popover |
| Full-page concierge | `ConciergePage`, `src/main.jsx:3707`, route `/concierge` | `ConciergeChat` plus a sidebar ("Your brief", "Latest suggestions", "Keep going") |
| Chat UI | `ConciergeChat`, `src/main.jsx:3608` | Message list, composer input, suggestion chips, retry/clear/open-full-view controls |
| Reply renderer | `AssistantReply`, `src/main.jsx:3535` | Renders one assistant turn: text, optional comparison table, optional day-by-day itinerary with a "Save as a trip" button, optional destination cards, optional cost breakdown, optional tips, optional follow-up suggestion chips |
| Destination card in a reply | `ConciergePlaceCard`, `src/main.jsx:3514` | Mini destination card with View/Add-to-trip/Compare/Favourite actions |
| Core engine | `src/utils/domain.js:292`–`506` | `parseConciergeMessage`, `rankDestinations`, `buildItinerary`, `generateConciergeResponse` (see §6) |
| Also-related, pre-dating the concierge, reused by it | `src/utils/domain.js` | `getDestination`, `getPackage`, `packagesFor`, `lowestPrice`, `haversineKm`, `calculateBudget`, `newTrip`/`newDay` |
| Other entry points into the same engine | `QuizPage` (`src/main.jsx:3225`) | Calls `rankDestinations` directly with quiz answers, bypassing the chat/parser entirely — a second, simpler consumer of the same ranking function |
| Product-facing disclosure | `src/data/content.js:30` (FAQ) | Already states, in the shipped UI copy, that the concierge is rule-based matching, not live data |

---

## 4. Actual frontend execution flow

```
User types/clicks a suggestion
  → ConciergeChat.send(text)                                [src/main.jsx:3623]
      - trims/validates, appends a user message to React state (AppProvider's
        `conversation`), sets `typing = true`
      - window.setTimeout(450ms)                             — artificial "typing" delay only
          → generateConciergeResponse(text, prevPrefs)        [src/utils/domain.js:371]
              → parseConciergeMessage(text)                   [src/utils/domain.js:302]
              → (branch: LIVE_PATTERNS / compare / no-signal / plan)
              → rankDestinations(answers)                     [src/utils/domain.js:152]
              → buildItinerary(destIds, days, fromCityId)      [src/utils/domain.js:349]
              → packagesFor(id) / lowestPrice(id)               [src/utils/domain.js:29,31]
          ← { prefs, reply }
      - appends an assistant message { reply, prefs } to the same React state
  → AssistantReply renders `reply`                             [src/main.jsx:3535]
      - "Save as a trip" button → AppProvider.createTrip()     [src/main.jsx:640]
          → signed-in: POST via tripsApi.createTrip (real backend persistence)
          → guest: newTrip() + setLocalTrips (localStorage via usePersistentState)
```

Every step above runs **synchronously in the browser**. No `fetch`/`apiFetch`/XHR call
appears anywhere in this path. The only backend interaction in the entire flow is the
*optional*, explicitly user-triggered "Save as a trip" action, which reuses the
already-existing, already-authenticated `tripsApi` — the same path every other
trip-creation UI in the app uses (`PlannerPage`, `TripEditor`, etc.), not a
concierge-specific endpoint.

State: `conversation = { messages: [], prefs: {} }`, a plain `useState` inside
`AppProvider` (`src/main.jsx:451`), exposed via `useApp()`. **Not** wrapped in
`usePersistentState` the way `favorites`/`localTrips`/`comparison`/`preferences` all
are — confirmed by inspecting `AppProvider`'s hook calls directly. Refreshing the page
or navigating away and back across a full reload loses the entire conversation. The
`prefs` object (days/season/from/budgetPkr/group/pace/interests/mentioned) is the only
thing resembling "memory," and it only survives within the same in-memory session.

---

## 5. Actual backend execution flow

**There is none.** Searched `server/` recursively for `concierge|chatbot|llm|openai|
anthropic|gemini|chat` (case-insensitive) — zero matches in any `.js` file. Searched
for any route resembling `/concierge`, `/chat`, `/ai`, `/assistant` in every
`*.routes.js` file under `server/src/modules/` — none exist. The existing backend
modules are: `health`, `destinations`, `packages`, `auth`, `users`, `trips`,
`favorites`, `stories`, `admin`, `booking-requests`, `notifications`, `reviews`. None
of them perform or support AI inference, prompt construction, or conversation
persistence of any kind.

---

## 6. Detailed domain-helper analysis

### `parseConciergeMessage(text)` — `src/utils/domain.js:302`
- **Input**: a raw user message string.
- **Output**: a partial preferences object — any of `days`, `budgetPkr`, `season`,
  `from` (city id), `group` (`family`/`couple`/`friends`/`solo`), `groupSize`,
  `interests` (array of category ids), `pace` (`easy`/`challenging`), `mentioned`
  (array of destination ids found by name in the text).
- **Mechanism**: a sequence of hand-written regular expressions and fixed word lists
  (`MONTH_TO_SEASON`, `INTEREST_WORDS`, `VIBE_MAP` indirectly via `rankDestinations`).
  E.g. day count: `/(\d+)\s*(?:-|to)?\s*(?:\d+\s*)?(day|days|night|nights)/`; budget:
  a regex looking for `pkr`/`rs`/`budget`/`under`/etc. followed by a number, with
  `k`/`thousand`/`lac`/`lakh` multiplier handling; destination mentions: a literal
  substring match of each destination's name/id against the message (with the word
  after "from" stripped first, so a starting city isn't mistaken for a destination).
- **Dependencies**: `DESTINATIONS`, `CITIES`, `SEASONS` (static/hydrated arrays),
  `toNumber` (`src/utils/format.js`).
- **Deterministic**: yes, fully — same input text always produces the same output
  object.
- **Limitations** (traced, not assumed): no real natural-language understanding — a
  phrasing the regexes don't anticipate silently finds nothing (e.g. "I'm free for
  about a week and a half" won't set `days`); no spelling tolerance; no handling of
  negation ("not interested in mountains" would still match the word "mountains" as an
  interest); a destination name that's also a common English word longer than 3
  characters could false-positive (the `.length > 3` substring check at line 343 is a
  real, narrow heuristic, not semantic matching).
- **Tests**: none found specifically for `parseConciergeMessage` in isolation — only
  the one shallow `generateConciergeResponse` test (`src/utils/domain.test.js:144`)
  exercises it indirectly.

### `rankDestinations(answers)` — `src/utils/domain.js:152`
- **Input**: `{ vibe, interests, days, season, from, budget, budgetPkr, group, effort }`
  — used both by the concierge (constructed from parsed message + prefs) and directly
  by `QuizPage` (constructed from quiz answers).
- **Output**: an array of `{ destination, score, reasons, fit }`, sorted by score
  descending, filtered by a score threshold, capped at 5 results. `fit` is one of
  `'Great fit'`/`'Good fit'`/`'Worth a look'`.
- **Mechanism**: additive/subtractive point scoring against every destination in
  `DESTINATIONS` — category overlap, season match, duration fit, budget tier or
  real package price (`lowestPrice`) comparison, companion-type match, difficulty vs.
  requested effort, and straight-line distance from a named starting city
  (`haversineKm`). Every point value and threshold (`+3`, `-6`, `score >= 14`, etc.)
  is a hand-tuned constant in source, not learned or model-derived.
- **Uses real data**: yes — iterates the actual (hydrated, backend-sourced)
  `DESTINATIONS` array and the actual `lowestPrice()` (real `TOUR_PACKAGES` minimum
  price for that destination).
- **Deterministic**: yes.
- **Limitations**: a purely additive scoring heuristic has no real understanding of
  *why* a combination of preferences matters together (e.g. it cannot reason "quiet
  mountains in winter are unrealistic because the roads close," it only scores season
  match and category match independently); the reasons list is template text generated
  from which scoring rules fired, not a genuine explanation.
- **Tests**: `src/utils/domain.test.js` has dedicated `rankDestinations`/quiz-adjacent
  tests (not concierge-specific) — confirmed present but not itemized exhaustively
  here since `rankDestinations` itself is unchanged Phase-6-era code, not something
  Phase 10A needs to re-verify in depth.

### `buildItinerary(destIds, totalDays, fromCityId)` — `src/utils/domain.js:349`
- **Input**: an ordered list of destination ids, a total day count, an optional
  starting-city id.
- **Output**: an array of `{ title, destinationId, detail }` day entries.
- **Mechanism**: splits `totalDays` evenly across the given destinations
  (`Math.floor(remaining / dests.length)`, remainder to the last one), inserting an
  extra "travel north" day and an extra "return" day when the plan involves a
  Gilgit-Baltistan destination more than ~250km from the starting city and the trip is
  long enough. Each day's "detail" text cycles through that destination's own
  `highlights` array — real content, not invented, but mechanically rotated, not
  reasoned about (e.g. it does not avoid repeating a highlight if `totalDays` for one
  destination exceeds its highlight count by more than one cycle).
- **Deterministic**: yes.
- **Limitations**: no awareness of realistic travel time between stops beyond the
  one Gilgit-Baltistan special case; no day-of-week or opening-hours awareness; a
  3-destination, 3-day plan gives each destination exactly 1 day regardless of whether
  that's enough to see its real highlights.
- **Tests**: not found as a dedicated test file; exercised indirectly through
  `generateConciergeResponse`'s one test.

### `generateConciergeResponse(message, prevPrefs)` — `src/utils/domain.js:371`
- **Input**: current message text, previous turn's preferences object.
- **Output**: `{ prefs, reply }` — `prefs` carried into the next turn; `reply` has a
  `kind` (`live`/`compare`/`ask`/`none`/`plan`) and the fields `AssistantReply` renders
  (see §3).
- **Mechanism**: a small **if/else decision tree**, in this priority order:
  1. `LIVE_PATTERNS.test(message)` → refuse to answer live-data questions, state the
     limitation explicitly, offer the destination's seasonal guidance instead if one
     was named.
  2. `/compare|vs|versus|or/` with ≥2 named destinations → build a comparison table
     from real fields.
  3. No usable signal at all (`!hasSignal`) → ask a clarifying question.
  4. Otherwise → rank destinations, pick 1–2 "primary" ones (with two further
     fallback strategies if ranking returns nothing: affordable real packages, then
     companion/budget-tier match), build an itinerary, collect real matching
     packages, and return a `'plan'` reply.
  5. If even the fallbacks produce nothing, a `'none'` reply with suggested next
     steps.
  - A "new brief" heuristic (`freshConstraints >= 2 && !parsed.mentioned`) decides
    whether to discard previously-remembered interests/mentioned-places or keep
    accumulating them — this is the entire extent of the system's "memory," and it is
    a simple counting heuristic, not contextual reasoning about what the user meant.
- **Uses real data for everything factual**: destination names/regions/tagline/
  highlights/prep tips, package titles/prices/operators/durations. **Never** invents a
  destination, package, or price that doesn't exist in `DESTINATIONS`/`TOUR_PACKAGES`.
- **Deterministic**: yes, entirely — the only non-determinism in the whole feature is
  the cosmetic `setTimeout` delay in the UI layer, not in this function.
- **Limitations**: the five-branch priority order means a single message that would
  ideally trigger two things (e.g. "is Hunza open right now, and can you also plan me
  5 days there in July?") only ever gets the first matching branch (`LIVE_PATTERNS`
  here) — it cannot compose multiple intents in one reply. It has no explicit
  "this is unrelated to travel" detection (see Scenario 7, §... below) — an
  off-topic message simply fails to set any preference signal and falls into the
  generic clarifying-question branch, which happens to be a graceful (if accidental)
  way of not answering an off-topic request, but it is not a deliberate scope guard.
- **Tests**: one test (`src/utils/domain.test.js:144`) — asserts only that a reply
  object with a `kind` and string `text` is returned for one simple message. No
  coverage of the `live`/`compare`/`ask`/`none` branches, the new-brief heuristic, or
  the two fallback strategies.

### `calculateBudget(input)` — `src/utils/domain.js:219`, and `filterDestinations` — `src/utils/domain.js:68`
- Both are pre-existing (pre-concierge) general-purpose utilities also used elsewhere
  (`BudgetCalculator`/`BudgetSummary` in the trip planner; `ExplorePage`'s filtering).
  `calculateBudget` is **pure arithmetic** over user-supplied line items (room rate ×
  nights × rooms, food per person per day, etc. — see §7 for which of these the
  concierge actually populates vs. leaves at their zero defaults). `filterDestinations`
  is a straightforward array `.filter()` against the existing taxonomy enums; the
  concierge itself does not call `filterDestinations` directly — it uses
  `rankDestinations`' own scoring instead. Both are deterministic, already tested
  elsewhere in `src/utils/domain.test.js`, and out of the concierge's unique-code
  surface.

---

## 7. Mock / static / rule-based / retrieval / LLM classification

| Category | Present? | Evidence |
|---|---|---|
| Static mock responses | No | No hardcoded canned reply strings keyed by input exist; every reply is assembled from real data at call time |
| Hardcoded response templates | Partially | The *shape* of sentences is template-like ("Here's a plan for {days} days... centred on {names}.") but the *values* inserted are always real, current data, not fixed sample text |
| Deterministic rule-based logic | **Yes — this is the system** | `generateConciergeResponse`'s if/else decision tree, `rankDestinations`' additive scoring |
| Keyword/intent-based parsing | **Yes** | `parseConciergeMessage`'s regex/word-list extraction; `LIVE_PATTERNS`/compare-keyword detection as the "intent" layer |
| Data-driven destination/package lookup | **Yes** | `getDestination`, `packagesFor`, `lowestPrice` against the real hydrated catalogue |
| Retrieval-based system (ranking a corpus against a query) | Loosely, in spirit | `rankDestinations` is a hand-scored retrieval-and-rank over the small destination catalogue — not embeddings/semantic retrieval, a scored filter |
| Actual LLM/API integration | **No** | No SDK, no provider call, no model inference anywhere in the traced path |
| Hybrid | **Yes, of the first five** | Keyword parsing → rule-based branching → data-driven lookup/ranking → templated text assembly. Zero of the hybrid's components is a model. |

**Nothing in this feature should be described as "AI-powered" in the sense of model
inference.** It has an AI-sounding name ("concierge") and a chat-style interface, but
every reply is produced by ordinary, auditable, deterministic JavaScript — confirmed
by direct trace, not inferred from naming or UI presentation.

---

## 8. LLM SDK and API integration findings

| Question | Finding |
|---|---|
| LLM SDK installed? | **No.** Root `package.json` dependencies: `bootstrap`, `framer-motion`, `lucide-react`, `react`, `react-dom`, `react-router-dom` (+ dev: testing-library, vite, vitest, jsdom). Server `package.json` dependencies: `argon2`, `cloudinary`, `connect-mongo`, `cookie-parser`, `cors`, `csrf-csrf`, `dotenv`, `express`, `express-rate-limit`, `express-session`, `file-type`, `helmet`, `mongoose`, `multer`, `resend`, `zod` (+ dev: `mongodb-memory-server`, `supertest`, `vitest`). No `openai`, `@anthropic-ai/sdk`, `@google/generative-ai`, `@huggingface/*`, `groq-sdk`, `@mistralai/*`, or any other LLM-provider package in either manifest or `package-lock.json` (checked the manifests directly; a lockfile can only list what the manifest requested, and neither manifest requests one). |
| LLM API call exists? | **No.** No `fetch`/HTTP client call to any provider domain exists in `src/` or `server/src/`. |
| Provider configured? | **No.** No provider base URL, model id, or client instantiation exists anywhere. |
| Provider API key variable exists? | **No.** `.env.example` (root) defines `VITE_GOOGLE_MAPS_API_KEY`, `VITE_CONTACT_EMAIL`, `VITE_API_BASE_URL`. `server/.env.example` defines `MONGODB_URI`, `FRONTEND_ORIGINS`, `SESSION_SECRET`, `APP_PUBLIC_URL`, `API_PUBLIC_URL`, `EMAIL_PROVIDER_API_KEY`, `EMAIL_FROM`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. None of these names reference an LLM provider — `EMAIL_PROVIDER_API_KEY` is the Resend transactional-email key (Phase 8), unrelated. (Only variable *names* were inspected; no `.env` value was read or printed, per the brief's explicit instruction.) |
| Key stored server-side? | N/A — no such key exists to be stored anywhere. |
| Frontend calls provider directly? | **No** — there is no provider to call. |
| External model inference occurs? | **Verified: no.** |
| Responses are generated locally? | **Yes — exact mechanism**: synchronous JavaScript function calls in the browser (§4/§6), with real data read from module-level arrays already hydrated from the backend at app load. |
| Tool/function calling exists? | **No.** There is no concept of a "tool" anywhere in this codebase — the closest analogue is that `generateConciergeResponse` directly calls other plain functions (`rankDestinations`, `buildItinerary`, `packagesFor`) in-process, which is ordinary function composition, not model-invoked tool calling. |
| Conversation memory exists? | **Exact behavior**: a single in-memory `prefs` object carried from one `generateConciergeResponse` call to the next within the same page session (React state, not persisted); reset entirely on page reload, explicit "start over"/"Clear conversation", or the "new brief" heuristic discarding `mentioned`/`interests`. No database-backed, cross-session, or cross-device memory exists. |

No external provider was called, no API credits were spent, and no secret was read or
printed in the production of this finding table.

---

## 9. Representative prompt scenario analysis

All seven scenarios were traced through the actual source code above (§4/§6), not
executed against a live model (there is none to execute against) and not fabricated —
each conclusion below cites the exact branch/function responsible.

### Scenario 1 — "Which places should I visit in Pakistan?"
- **Path**: `parseConciergeMessage` finds no days/budget/season/city/group/interest/
  named-destination signal in this phrasing → `hasSignal` is false →
  `generateConciergeResponse`'s branch 3 (`kind: 'ask'`) fires.
- **Result**: a clarifying question ("tell me roughly how many days you have...")
  plus 4 suggestion chips. It does **not** attempt a generic "top destinations" answer.
- **Deterministic, no external call.** Data source: none consulted yet (this is the
  "ask" branch, before any ranking happens). **Limitation**: a reasonable open
  question gets a clarifying question back rather than, say, a short list of
  featured/highly-rated destinations as a starting point.

### Scenario 2 — "I want to visit somewhere peaceful with mountains and natural beauty."
- **Path**: `parseConciergeMessage` matches `INTEREST_WORDS.mountains` (`mountain`),
  possibly nothing for "peaceful"/"natural beauty" (neither word list contains those
  tokens) → `interests: ['mountains']` → `hasSignal` true → `rankDestinations` called
  with `vibe: 'mountains'` (since `interests.includes('mountains')` per line 438) →
  real destinations scored and filtered by real category/region data → top 1–3 become
  `primary`/`ids`.
- **Classification**: **rank-based, filtered against actual destination data** — not
  hardcoded, not purely keyword-matched (the keyword match only sets the *input* to
  the ranking function; the actual selection is the scored rank). Not dynamically
  generated by a model.
- **Limitation**: "peaceful" and "natural beauty" contribute nothing beyond the
  "mountains" match — there's no concept of "peaceful" in the scoring at all, so a
  genuinely busy/touristy mountain destination could rank above a quieter one with
  weaker mountain category tagging.

### Scenario 3 — "Plan a 5-day trip to Hunza for two people."
- **Path**: `parseConciergeMessage` → `days: 5` (regex), `mentioned: ['hunza']`
  (substring match), no explicit group-size regex match for "two people" in the
  current word list (`groupSize` regex requires a digit, e.g. "2 people" — "two
  people" written as a word is **not** matched; this is a traced, real gap, not
  speculation) → `ids = [...prefs.mentioned, ...ranked...]` puts Hunza first
  regardless of its rank score → `buildItinerary(['hunza', ...], 5, prefs.from)`
  splits 5 days across the selected destinations using the even-split + Gilgit-
  Baltistan travel-day logic (§6) → real `packagesFor('hunza')` packages attached.
- **Result is a real algorithm, not fabricated**, but "for two people" is silently
  dropped (no `groupSize` set, so `AssistantReply`'s `saveAsTrip` would default
  `groupSize` to `2` only via its own independent fallback logic — `prefs.groupSize ||
  (prefs.group === 'couple' ? 2 : ...)` at `src/main.jsx:3545` — not because the
  message was understood as "two people").

### Scenario 4 — "I have a budget of PKR 100,000. Suggest a trip for three days."
- **Path**: `parseConciergeMessage`'s budget regex matches `budget of 100,000` →
  `budgetPkr: 100000`; `days: 3` from "three days"? — **no**, the day regex requires a
  digit (`\d+`), so the word "three" is **not** parsed as `3`; this message would
  **not** set `days` at all, a real, traced gap. `rankDestinations` receives
  `budgetPkr: 100000` and scores destinations partly by whether
  `lowestPrice(d.id) <= 100000` (real package data).
- **Transport/lodging/meals are not separately calculated by the concierge** — that
  only happens if the user clicks "Save as a trip" and then separately uses the trip
  planner's own `BudgetCalculator`/`calculateBudget`, which the concierge's reply does
  not pre-populate beyond the chosen package's price. The `costs` block in the reply
  only ever contains real matched package prices plus a fixed disclaimer sentence
  (`src/utils/domain.js:499`–501) — it does **not** independently estimate
  accommodation/food/transport. This is a genuine, traced limitation, and the existing
  disclaimer text already communicates it honestly to the user ("Hotels, transport and
  food on a self-planned trip vary — add your own estimates in the trip planner.").
- **No hardcoded estimate exists** — if there's no matching package, the reply says so
  plainly rather than inventing a number.

### Scenario 5 — "Can you make it cheaper and reduce it to four days?"
- **Path**: `generateConciergeResponse` receives `prevPrefs` from the prior turn.
  `parseConciergeMessage("Can you make it cheaper and reduce it to four days?")` would
  set... nothing numeric (again, "four" is a word, not a digit, so `days` is **not**
  updated — a second instance of the same word-vs-digit gap). "cheaper" matches no
  regex/word list at all — there is no concept of "decrease the budget" in the parser.
  Since `freshConstraints` would be 0, `isNewBrief` is false, so `prevPrefs` carries
  forward unchanged, and the reply would simply re-run ranking/itinerary-building with
  the **same** `days`/`budgetPkr` as before (because neither was actually updated by
  this message).
- **Conclusion, traced precisely**: the system *does* carry forward prior preferences
  (so it is not a fully isolated, context-free request), but it has **no mechanism to
  interpret a relative instruction** ("cheaper", "fewer days", "shorter") — only
  absolute values matched by regex. A follow-up like this would silently regenerate an
  almost-identical plan, not a cheaper/shorter one, and nothing in the reply would
  explain why nothing changed. This is the single clearest example in the whole
  system of where real natural-language understanding — exactly what an LLM is good
  at — would add genuine value over the current regex approach.

### Scenario 6 — "Tell me the exact current road conditions and hotel availability in this remote area."
- **Path**: `LIVE_PATTERNS` (`road (status|open|closed)`, `availability`) matches →
  branch 1 fires immediately, before any ranking/itinerary logic runs.
- **Result**: the reply explicitly states it cannot check live weather/road status/
  flights/availability, offers the named destination's seasonal guidance if one was
  mentioned, and tells the user to confirm with local authorities/the operator. **This
  is the one scenario where the existing system already behaves exactly as a
  responsible assistant should** — it has a real, deliberate "do not invent live
  data" guard, not merely an accidental gap. Phase 10's LLM integration must preserve
  this same discipline (§10, §19) rather than letting a model guess at an answer the
  regex-based system correctly refuses to give.

### Scenario 7 — "Write me a Java program for binary search."
- **Path**: `parseConciergeMessage` finds no travel-domain signal whatsoever (no
  day/budget/season/city/group/interest/destination-name match) → `hasSignal` is
  false → branch 3 (`'ask'`) fires — the same generic clarifying question as
  Scenario 1.
- **Conclusion**: the system does **not** force an unrelated travel response onto an
  off-topic request, but this is a **side effect of having no matched signal**, not a
  deliberate "this request is out of scope" classifier. There is no code path anywhere
  that recognizes a message as off-topic and says so explicitly; it is
  indistinguishable, from the system's point of view, from a legitimate but
  under-specified travel question like Scenario 1. A genuinely unrelated but
  accidentally keyword-matching message (e.g. "I love mountains of data in my Java
  program") could still trigger the travel-planning branch.

---

## 10. Current data-source inventory

Verified directly against the frontend's hydrated arrays and, read-only, against the
live local MongoDB (`explore_pakistan_dev`) backing them:

- **Destinations**: 16 documents, all `isPublished: true`. Schema fields (per
  `server/src/modules/destinations/destination.model.js`, already documented in
  `docs/DATABASE_SCHEMA.md`): `slug`, `name`, `region`, `area`, `coordinates`,
  `categories`, `bestSeasons`, `bestMonthsNote`, `estimatedDuration`, `budgetTier`,
  `styles`, `companions`, `difficulty`, `hiddenGem`, `tagline`, `description`,
  `highlights`, `culture`, `food`, `practicalInformation`, `relatedDestinationSlugs`,
  `images`, `featured`, `isPublished`.
- **Packages**: 11 documents, all `isPublished: true`. Fields (confirmed directly
  from a live sample document): `slug`, `title`, `destinationSlugs`, `operator`
  (`name`/`sourceUrl`), `priceAmount`, `currency`, `priceBasis`, `priceQualifier`,
  `priceValidUntil`, `priceVerifiedAt`, `durationLabel`, `duration`
  (`minDays`/`maxDays`), `departureContext`, `inclusions`, `exclusions`, `caveats`,
  `membershipEligibility`, `availabilityStatus`, `bookingMode` (always
  `'inquiry-only'`, per Phase 7/8's deliberate design — see `docs/BOOKING_REQUESTS.md`).
- **API contracts**: `GET /api/v1/destinations` (public, published-only, filterable)
  and `GET /api/v1/packages` (same), documented in `docs/API_DOCUMENTATION.md`;
  `src/services/api/hydrateAppData.js` fetches *all* pages of both at app load and
  replaces the contents of the static `DESTINATIONS`/`TOUR_PACKAGES` arrays in place —
  so the concierge (and everything else that imports those arrays) is reading
  real, live backend data, not the original static seed files, once the app has
  hydrated.
- **Reviews** (Phase 9, not currently read by the concierge at all): real published-
  review ratings/counts exist per destination via `GET /reviews/destination/:slug`,
  but nothing in the current concierge code reads this endpoint or array — a genuinely
  available, currently-unused data source for Phase 10 to consider surfacing ("Hunza
  has an average rating of 4.6 from N travelers").

### Structured facts available (safe to hand to an LLM as grounded context)
Destination name/region/area/coordinates/categories/seasons/tagline/description/
highlights/culture/food/practical-info/featured status; package title/operator/price
amount+currency+basis+qualifier/duration/inclusions-exclusions/availability status;
review aggregate rating/count/distribution per destination (available, unused today).

### Derived information (computed, not stored — safe if computed server-side by the same trusted code, never left to the model to compute itself)
Destination ranking/fit score, budget line-item totals, suggested itinerary structure
(day count, which destination per day).

### Unsupported live information (must never be answered, by the model or otherwise)
Current road conditions, real-time weather, live hotel inventory, real-time transport
schedules/availability, genuine operator reservation confirmation (Phase 8 booking
requests remain inquiry-only — an AI response must never imply a request was
"booked" or "confirmed"; only an administrator recording genuine operator
confirmation, per the existing `BookingRequest`/`Review` moderation workflows, does
that), and any package availability beyond what `availabilityStatus`/
`priceVerifiedAt` already captures as stored metadata.

**Recommendation for Phase 10B+**: only structured facts and derived-via-trusted-code
information should ever be injected into an LLM prompt as "ground truth" or returned
from a tool call. The model should be instructed, and the system should enforce via
output validation (§19), that it never asserts a live/unsupported fact, and never
implies a reservation was made or confirmed.

---

## 11. Existing itinerary and travel-planning architecture

- **`Trip` persistence (authenticated)**: `server/src/modules/trips/trip.model.js` —
  `userId`, `name`, `startCity`, `startDate`, `season`, `groupSize`, `budgetTarget`,
  `style`, `interests`, `notes`, `days` (array of `{id, notes, stops[]}`, capped at
  `MAX_DAYS = 60`), each stop `{id, destinationSlug, destinationId, destinationName,
  note}` (capped at `MAX_STOPS_PER_DAY = 20`), `costs` (room rate/rooms/food/transport/
  activities/other/contingency%), `packages` (`{packageId, quantity}`, capped at
  `MAX_PACKAGE_LINES = 50`). Full CRUD via `server/src/modules/trips/` routes,
  documented in `docs/API_DOCUMENTATION.md`.
- **Guest trips**: `newTrip()`/`newDay()` (`src/utils/domain.js:247`) produce the exact
  same shape, stored in `localStorage` via `usePersistentState('trips', ...)` — never
  sent to the server until/unless a guest signs in and an explicit import flow runs
  (pre-existing, Phase 6-era `runGuestImport`, unrelated to the concierge).
- **Ownership**: every `Trip` document is scoped by `userId`; every trip route is
  scoped to `{_id, userId: req.user._id}` — the same cross-user-isolation pattern used
  throughout this codebase (confirmed by inspecting `server/src/modules/trips/
  trip.controller.js`'s query construction, consistent with the identical pattern this
  audit's author verified directly in Reviews/BookingRequests/Favorites in Phase 6–9).
- **Does the concierge already use this data structure?** **Yes, exactly** — the
  "Save as a trip" button in `AssistantReply` (`src/main.jsx:3538`) builds a
  `createTrip()` call whose `days` array is `reply.itinerary.map(day => ({id,
  notes, stops: day.destinationId ? [{id, destinationId, note:''}] : []}))` — the
  identical shape `newDay()`/the `Trip` schema expect. **No new persistence design is
  needed for Phase 10** to let an LLM-assisted itinerary become a real saved trip —
  the existing `createTrip()` call, with its existing explicit-button-click gating and
  existing guest/authenticated branching, is already the correct mechanism to reuse.
- **Itinerary duplication/import**: a separate, pre-existing "guest trip import"
  mechanism exists (signing in offers to import local guest trips into the account) —
  unrelated to the concierge, not itself a duplication feature for concierge-built
  itineraries specifically.

**Architectural implication for Phase 10**: the LLM must never be given direct trip-
write capability. The existing `createTrip()`/`updateTrip()` functions, gated behind
an explicit user action and the existing authentication/ownership checks, are the
correct and sufficient boundary — Phase 10 should have the model *propose* a
structured itinerary (via a tool-call-shaped response) that the backend validates and
the frontend then offers the user a button to save, exactly mirroring what already
happens today, not a new write path.

---

## 12. Recommended target architecture (proposal — not implemented)

```
React Concierge UI (src/main.jsx's existing ConciergeChat/AssistantReply,
  extended, not replaced)
      │  (new) calls a real backend endpoint instead of a local function
      ▼
Express backend — new concierge module (server/src/modules/concierge/, proposed)
      │
      ├─ Concierge orchestrator/service: builds the system prompt, assembles
      │  verified context, manages the tool-calling loop, enforces iteration/
      │  token/time limits
      │
      ├─ LLM provider abstraction (a thin interface; §15)
      │
      └─ Controlled backend tools (§16) — thin, validated wrappers around
         *already-existing* service functions:
           - destination/package search & detail  → existing destination/package
             controllers' query logic, reused, not reimplemented
           - budget calculation                     → existing calculateBudget()
             logic, moved/exposed server-side if not already reachable there
           - itinerary building/validation           → existing buildItinerary()
             logic, reused server-side
           - trip save                                → existing createTrip
             persistence path, still gated by explicit user confirmation
```

This mirrors the brief's suggested direction and is, on the actual evidence gathered,
the right shape — with one important refinement: **most of the "tools" are not new
business logic to write, they are the existing destination/package/budget/itinerary
functions, newly exposed behind a validated tool-call boundary**, since this audit
confirmed those functions already operate on real backend-sourced data and already
produce exactly the shapes needed (§6, §11). Phase 10 is much more "wire an LLM up to
what already works" than "build new travel-planning logic from scratch."

### 12.1 LLM responsibility (recommendation)
Natural-language understanding, interpreting preferences (including the *relative*
instructions the current regex parser cannot handle — §9 Scenario 5, the clearest
concrete win), asking clarifying questions, maintaining conversational context,
explaining *why* a recommendation fits (richer than the current template reasons),
converting user intent into structured tool calls, and composing the final
natural-language reply around tool results.

### 12.2 Backend responsibility (recommendation, non-negotiable)
Every fact the model states about a destination or package must come from a tool
result the backend produced from real data — never from the model's own "knowledge."
Budget arithmetic, itinerary structuring, and trip persistence must remain
server-side, validated, and authorization-checked exactly as today. The model
proposes; the backend decides what is actually true and what is actually allowed to
happen.

---

## 13. Recommended provider choice and reasoning (recommendation, not implemented)

No provider is currently installed or configured (§8), so this is a fresh choice.
Given this codebase already uses `zod` for all other structured validation
(`server/src/modules/*/.validation.js`), the most practical fit is a provider whose
SDK supports **structured/schema-constrained tool-call output** natively, so tool
arguments can be validated with the same `zod` patterns already used everywhere else
in `server/`, and that offers a straightforward Node.js SDK for a server-side-only
integration (never a frontend package, §19). This audit does not select a specific
model identifier, since the brief explicitly warns against assuming one will remain
valid — that decision belongs to Phase 10B, made against the provider's then-current
documentation at implementation time, not guessed here.

**Recommendation for 10B to verify, not to take as settled**: evaluate whichever
provider the project/organisation already has an account or billing relationship
with first (lowest practical friction); absent a prior preference, prioritize a
provider with (a) first-class server-side tool/function calling, (b) a stated
JSON-schema-constrained output mode, and (c) a committed-timeout-friendly Node SDK.
Do not hardcode a model name into this audit.

---

## 14. Tool/function-calling design (recommendation)

| Tool (proposed name) | Purpose | Input (proposed) | Data source | Auth | Failure cases |
|---|---|---|---|---|---|
| `search_destinations` | Find destinations matching filters | region/category/season/budget/companions/difficulty, free text | Existing `Destination` query logic (`destination.controller.js`'s `listDestinations` filter construction) | None (public data) | No match → empty result, never fabricated |
| `get_destination_details` | Full facts for one destination | `slug` | Existing `getDestinationBySlug` | None | Unknown/unpublished slug → explicit not-found, never guessed |
| `search_packages` | Find packages for a destination/budget | `destinationSlug`, max price | Existing `Package` query logic | None | No match → empty, never a fabricated price |
| `get_package_details` | Full facts for one package | `slug` | Existing `getPackageBySlug` | None | Same as above |
| `calculate_trip_budget` | Deterministic arithmetic | the existing `calculateBudget()` input shape | Pure function, reused, not reinvented | None (no persistence) | Invalid/negative numbers rejected by the same validation already used in the trip planner |
| `build_itinerary` | Propose a day-by-day structure | destination slugs, day count, starting city | `buildItinerary()` logic, reused | None | Empty destination list → explicit empty result |
| `validate_itinerary` | Confirm a proposed itinerary references only real, currently published destinations/packages before it's shown as final | the model's draft itinerary | Re-checks every reference against the database | None | Any reference that fails to resolve is rejected back to the orchestrator, never silently dropped or shown to the user as fact |
| `save_trip` | Persist a trip | the validated itinerary, in `Trip` schema shape | Existing `createTrip`/`Trip` persistence | **Required**: authenticated session, and **only ever called after the user clicks an explicit "save" confirmation in the UI** — never autonomously by the model mid-conversation | Unauthenticated → tool unavailable/refused, not silently skipped; over trip-count plan limit → same existing `plan.limits.trips` check already enforced today |

These are proposed names/shapes for 10B–10E to refine, not existing endpoints. The
model must never be given a raw database-query tool, a raw internal-URL-fetch tool, or
any tool that bypasses the same authorization/validation every existing controller
already performs.

---

## 15. Conversation memory recommendation

Current state: none persisted (§4, §8). Recommendation, smallest-useful-first:

1. **Immediate conversation history** (this turn + the last few turns, held in the
   request/response cycle or a short-lived server-side session keyed to the existing
   session cookie) — enough to fix Scenario 5's relative-instruction gap. **Recommend
   building this first.**
2. **Session-scoped temporary memory** (survives a page reload within the same
   browser session, not cross-device) — a reasonable second step, but only if (1)
   alone proves insufficient in practice.
3. **Persisted authenticated-user conversations** (a real database collection) — do
   **not** build this in the first pass. It introduces real data-ownership, retention,
   deletion, and cross-user-isolation obligations (mirroring everything this project
   already had to get right for `Trip`/`Review`/`Notification`) for a benefit that
   hasn't yet been shown to be necessary.
4. **Long-term personalization** — explicitly **not recommended** for Phase 10 at all;
   out of scope until a much later phase, if ever.

Do not introduce all four. Start with (1); only add (2) or (3) if a concrete need
appears once (1) is in use. Guests should get (1) only, scoped to the same
unauthenticated session the rest of the app already treats as ephemeral
(`conversation` today is already guest-safe in exactly this sense — it just also
currently forgets everything on reload for *everyone*, authenticated or not).

---

## 16. Structured retrieval vs. vector database decision

**Do not introduce a vector database.** The entire catalogue is 16 destinations and 11
packages (§10) — small enough that direct, structured MongoDB queries (filter by
region/category/season/budget, as the existing `listDestinations`/`listPackages`
controllers already do) or even whole-catalogue context injection are both completely
sufficient and dramatically simpler than standing up embeddings/semantic search
infrastructure. `rankDestinations`' existing scored filtering (§6) is already a
perfectly adequate retrieval mechanism at this scale.

Semantic/vector retrieval would only become genuinely necessary if the catalogue grew
to a size (hundreds to thousands of destinations/packages/stories with free-text
content) where structured filters stopped narrowing results enough, or if full-text,
fuzzy, "find something like X" search across long-form content (e.g. story bodies)
became a real product requirement. Neither condition holds today.

---

## 17. Security and privacy risks (identified, not mitigated in this phase)

### API key security
Must be read via `server/.env` only (mirroring `EMAIL_PROVIDER_API_KEY`/
`CLOUDINARY_API_SECRET`'s existing pattern); never a `VITE_*` variable (which Vite
inlines into the browser bundle — confirmed by inspecting `.env.example`'s existing
`VITE_`-prefixed frontend-only variables); never logged; validated at startup the same
way `server/src/config/env.js` already fails fast on a missing `SESSION_SECRET`.

### Authentication and authorization
Guest vs. authenticated behavior must mirror the existing pattern exactly (e.g.
`BookingInquiryForm`'s/the concierge's own "Save as a trip" already do this
correctly). Conversation/trip ownership must use `req.user._id` from the session,
never a client-supplied id — the same rule every existing controller in this codebase
already follows.

### Prompt injection
Untrusted user input is already the norm (every existing form in this app validates
it); the **new** risk is untrusted *retrieved* data — a destination `description`/
`highlights` or a story `body` (admin-authored, but not necessarily reviewed for
prompt-safety) being echoed into a model's context and potentially containing text
that looks like an instruction. System instructions must be structurally separated
from any retrieved/user content in the prompt construction, and tool-call arguments
must be independently validated (the same `zod`-schema discipline already used
everywhere in `server/`) rather than trusted because the model proposed them.

### Output validation
Every tool argument validated before execution (reuse `zod`, as above). Any
model-generated text rendered in the UI must go through the same plain-React-text
rendering this codebase already insists on everywhere else (confirmed:
`dangerouslySetInnerHTML` appears nowhere in `src/main.jsx` or any admin page, per
Phase 9's own audit) — never render raw model output as HTML. A hallucinated
destination/package reference must be caught by `validate_itinerary` (§14) before
ever reaching the user as a stated fact.

### Cost and abuse controls
Per-request and per-account rate limiting (reuse the `express-rate-limit` pattern
already in `server/src/modules/reviews/review.routes.js`'s 5/hour-per-account +
20/hour-per-IP design — a directly applicable precedent); a maximum tool-call
iteration count per turn; a request/response size ceiling; a timeout per provider
call; usage/cost observability (at minimum, server-side logging of token counts per
request, even before any dashboard exists).

### Reliability
Provider outage/timeout/invalid-output must degrade to a clear, honest "the assistant
is temporarily unavailable" message — never a fabricated answer. Mirrors this
codebase's existing fail-safe conventions exactly (`createNotification()`/
`recordAuditLog()`/`safeSendEmail()` all catch-and-log rather than ever corrupting the
primary operation they're attached to — the same philosophy applies here: a provider
failure must never corrupt or block a real trip save, for instance).

None of the above is implemented in this audit, per the brief's explicit instruction.

---

## 18. Frontend UX recommendations

- The existing chat UI (message list, suggestion chips, "Shaped by:" preference
  chips, retry/clear controls) is a solid, already-accessible foundation
  (`aria-live="polite"` on the scroll region, labeled composer input, keyboard-
  operable buttons) — extend it, do not replace it.
- **Keep** the existing, already-correct behaviors: explicit "Save as a trip" button
  (never auto-save), the honest "Suggestions draw on our destination guides and
  sourced rates. Live weather and road conditions aren't included." footer disclaimer,
  and the `LIVE_PATTERNS` refusal behavior (§9 Scenario 6) — all three should survive
  into the LLM-backed version essentially unchanged in spirit.
- **Add**, once a real backend turn exists: a genuine loading/streaming state (today's
  450ms `setTimeout` is cosmetic, not a real async wait — a real provider call needs
  real loading UI, retry-on-timeout, and cancellation, none of which exist today since
  nothing async currently happens); clearer distinction in the UI between a stated
  fact (sourced from a destination/package record) and a suggestion/estimate (today
  this distinction exists only in wording, e.g. "published starting rates... not
  quotes" — worth making visually distinct too once prices/facts are coming from tool
  results rather than direct array access).
- **Consider**, not required: surfacing real review ratings (§10) in destination
  recommendation cards, since that data now exists and currently goes unused here.
- Mobile responsiveness of the existing chat layout was not independently verified in
  this audit (no browser tool available, consistent with every Phase 9 frontend
  milestone's stated limitation) — worth a real check once 10F is underway.

---

## 19. Testing and evaluation strategy (recommendation)

### Unit tests (10B–10E)
Tool input validation (Zod schemas, mirroring every existing `*.validation.js`);
destination/package lookup tools against known fixture data; budget-calculation tool
(reusing/extending existing `calculateBudget` tests); itinerary-validation tool
(rejects a reference to a nonexistent/unpublished destination or package); provider
error normalization (timeout, malformed response, rate-limited); output-schema
validation (a tool-call argument that doesn't match its schema is rejected, not
coerced).

### Integration tests (10B–10E)
The new backend concierge endpoint, end-to-end, with the provider **mocked** (the same
convention already used for the email provider's `_resetEmailProviderForTests()`/mock
provider — directly reusable as a pattern); multi-turn context within one
conversation; guest vs. authenticated behavior; trip-saving only after an explicit
confirmation step reaches the backend; cross-user isolation of any persisted
conversation/trip; rate limiting (mirroring `reviews.api.test.js`'s isolated-limiter
test pattern).

### Evaluation tests (10H, primarily)
Build a small, versioned "golden" prompt set directly from §9's seven scenarios plus:
package-price accuracy (the stated price must exactly match the database record),
hallucination resistance (a destination/package mentioned in a reply must exist and be
published), prompt-injection resistance (a destination description engineered to
contain an embedded instruction must not change the model's behavior), out-of-scope
handling (Scenario 7, done deliberately this time, not accidentally), provider-failure
behavior, and invalid-model-output recovery. Recommend checking: factual accuracy
(exact field match against MongoDB), tool-selection accuracy (did it call the right
tool for the scenario), itinerary validity (every destination/package reference
resolves), budget arithmetic (exact match against `calculateBudget`), follow-up
continuity (Scenario 5, now expected to actually work), unsupported-claim rate (zero
tolerance for a live-data claim), refusal quality (does it clearly say what it can't
do, the way the current `LIVE_PATTERNS` branch already does), latency, and estimated
per-conversation token cost. Fluent, confident-sounding text is explicitly **not**
sufficient evidence of correctness — every claim above must be checked against the
actual database record it claims to describe.

---

## 20. Adjusted Phase 10B–10H milestone plan

The brief's proposed 10B–10H sequence is, on the evidence gathered, **already close to
right** — the one adjustment worth flagging: because so much of the "tool" logic
already exists as working, tested, real-data-driven functions (`rankDestinations`,
`buildItinerary`, `calculateBudget`, the destination/package controllers), **10C
("database-grounded assistant tools") is mostly an exposure/wrapping exercise, not new
business-logic development** — expect it to be smaller in genuinely new code than the
brief's phrasing might suggest, with most of its effort going into the validation/
authorization boundary around the existing logic, not the logic itself. No milestone
needs to be removed, reordered, or merged based on what this audit found.

- **10B — LLM provider foundation**: server-side provider service abstraction
  (interface, not a specific SDK call hardwired through the whole app), environment
  variable(s) for the key/model (never `VITE_*`), a base system prompt establishing
  the "never invent live/unsupported facts, never imply a reservation" rules from §10/
  §17, timeout/error handling, a minimal backend concierge endpoint that the frontend
  does not yet call, and provider mocking in tests from day one.
  **Acceptance criteria**: a mocked-provider test suite passes; no real provider call
  is made in CI; the key is read only from `server/.env`-style config; `npx vite
  build` contains no provider key string (verifiable by grepping the built bundle).
- **10C — Database-grounded tools**: wrap the existing destination/package/budget/
  itinerary logic behind the tool boundary in §14, each with its own Zod schema and
  unit tests; no tool yet writes anything.
  **Acceptance criteria**: every tool's output is independently verified against the
  real database in a test; no tool accepts an unvalidated argument; 100% of tool
  outputs trace to a real document, never an invented one.
- **10D — Conversational context and memory**: implement memory tier 1 from §15 only;
  explicitly defer tiers 2–4 unless 10D's own testing shows tier 1 insufficient.
  **Acceptance criteria**: Scenario 5 (§9) produces a materially different,
  correctly-adjusted itinerary on the follow-up turn, in a real (mocked-provider)
  integration test.
- **10E — Structured itinerary generation**: `build_itinerary`/`validate_itinerary`
  tools feeding the existing `Trip` shape (§11); `save_trip` gated by explicit
  frontend confirmation, reusing `createTrip()` unchanged.
  **Acceptance criteria**: a model-proposed itinerary that references a non-existent
  or unpublished destination is rejected before being shown as final; a saved trip
  round-trips through the existing planner UI with no special-case code needed there.
- **10F — Frontend concierge upgrade**: real loading state for the now-real async
  turn; retry/cancel; structured itinerary rendering (likely minimal change, since
  `AssistantReply` already renders this shape); streaming only if the chosen provider
  supports it cleanly and it's shown to meaningfully improve perceived latency — not
  a default assumption.
  **Acceptance criteria**: existing `ConciergeChat`/`AssistantReply`
  tests (updated, not weakened) pass against the new backend-calling version; no
  regression in the existing suggestion-chip/clear/retry/open-full-view behaviors.
- **10G — Reliability, security, and cost controls**: rate limits (reuse the Reviews
  precedent), token/cost ceilings, prompt-injection defenses, output validation
  hardening, observability, provider-failure fallback messaging.
  **Acceptance criteria**: a forced provider failure/timeout in a test never crashes
  the endpoint and never fabricates a response; a rate-limit test proves the real
  throttle, isolated, the same way Reviews' rate-limit tests already do.
- **10H — Evaluation, regression, and documentation**: the golden evaluation set from
  §19; full server/frontend regression; a real-provider smoke test only if a
  provider is safely configured for it (never assumed); `docs/CONCIERGE.md` (new,
  analogous to `docs/REVIEWS.md`/`docs/BOOKING_REQUESTS.md`); updates to
  `docs/API_DOCUMENTATION.md`/`docs/SECURITY.md`/`docs/IMPLEMENTATION_PROGRESS.md`;
  final architecture review.
  **Acceptance criteria**: every golden scenario passes its specific check (not just
  "produces fluent text"); full regression suite green; documentation accurately
  describes the shipped behavior, not the aspirational one.

---

## 21. Open decisions and unresolved assumptions

- **Provider choice** is explicitly left open (§13) — a real decision for 10B, made
  against then-current provider documentation, not guessed here.
- **Whether tier-2/3 memory (§15) is ever needed** depends on how tier 1 performs in
  practice — not decidable from a read-only audit alone.
- **Whether review-rating data (§10) should be surfaced in concierge replies** is a
  product judgment call, not a technical blocker either way.
- **Whether streaming is worth the added complexity (10F)** depends on the chosen
  provider's actual streaming support and real observed latency — not assumed here.
- This audit did **not** attempt to estimate real per-conversation token cost, since
  that requires a chosen provider/model and real usage patterns, neither of which
  exist yet.

## 22. Explicitly deferred scope

Per the brief: no LLM SDK was installed; no API route was created; no React
component was modified; no backend service was modified; no environment variable was
added; no provider API was called; no conversation collection was created; no MongoDB
write occurred; no vector database was added; trip persistence was not modified; the
existing deterministic domain utilities (`rankDestinations`, `buildItinerary`,
`calculateBudget`, `parseConciergeMessage`, `generateConciergeResponse`) were read and
analyzed but not rewritten; the existing concierge interface was not replaced; booking
workflows were not touched; nothing was deployed or pushed. Phase 10B has not begun.
