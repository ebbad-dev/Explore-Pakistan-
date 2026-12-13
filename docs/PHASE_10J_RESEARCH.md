# Phase 10J — Deep Supplier, Accommodation, Food & Market Research

Status: **Phase 10J research is closed (Pass 1, Pass 2, Pass 2.1, Pass 2.2, Pass 3, Pass 3.1), all
honestly scoped, none exhaustive. See §27 for the final research-closeout decision: this research is
judged complete enough to support Phase 11A implementation, without claiming any supplier is
verified, licensed, or partnered.**

> **How to read this document.** Sections 1–24 below preserve the **Pass 1 research snapshot**
> essentially as originally written, including its own final-counts summary (§24). That snapshot is
> useful for understanding how the research developed, but several of its statements (e.g. "zero
> restaurant leads," "zero researched Instagram profiles," "only two competitors visited," "Hunza
> Serena Inn's property page not found," "nothing committed or pushed") were **superseded by Pass 2,
> Pass 2.1 and Pass 2.2**. **Section 25 is the current, updated combined position.** Where anything
> in §1–§24 conflicts with §25, §25 is authoritative. §24 should be read as **"Pass 1 snapshot —
> superseded by the updated Pass 2.2 summary in §25,"** not as this document's current bottom line.

Pass 1 covered trip-planner/itinerary/budget code audits, official-register desk research, PATO
operators, one accommodation property, and two competitors. Pass 2 validated and corrected all
seven CSV files with a real parser, investigated a newly-named GB e-tourism portal, strengthened
Hunza Serena Hotel's identity/contact/booking-path evidence, added one Instagram-discovered
supplier lead, added the first restaurant record in either pass, and expanded competitor research
to three more Pakistani platforms. Pass 2.1 was a narrowly-scoped **corrective pass** performed
after an independent review of the published Pass 2 deliverables: it fixed a stale duplicate NOTE
row, corrected a supplier's administrative location and destination identifier, added a missing
source-register entry, corrected the Hunza Serena property's canonical name (official name is
**Hunza Serena Hotel**; "Hunza Serena Inn" is an Apricot Tours/OTA alias, not the official name),
corrected an inaccurate TripMarshals booking-model description, and corrected an unsupported
"established, successful norm" claim about upfront pricing. Pass 2.2 is a further, even more
narrowly-scoped **data-hygiene pass** (not a new research campaign) performed after a second
independent review: it removed explanatory prose that had been embedded in structured
canonical-name/property-name fields, corrected a self-contradictory Hunza operator count by
adopting and documenting an explicit counting rule, corrected an unverified Instagram
hashtag-discovery URL that had been presented as a verified business profile, added two missing
source-register entries (the property's own Instagram, Cafe De Hunza's website), and corrected an
unsupported assumption that a well-known chain affiliation exempts a property from registration
requirements. Full detail for all sub-passes is in `docs/research/PHASE_10J/PASS_2_CHANGELOG.md`;
§25 below summarizes the current combined position.

No application code, API, Mongoose model, or production data was changed in any pass. No supplier
was contacted. No booking, form, payment, login, CAPTCHA or robots restriction was attempted or
bypassed (Pass 2.1's TripMarshals check reached an account sign-in wall and deliberately stopped
there). **Publication status:** Pass 2 itself stopped with local, uncommitted working-tree edits,
per its own stop condition. Those eight files were subsequently reviewed and published in commit
`ad13412ed6b1c0da60fb547dc388bbd1bea5f91e` on `origin/main`. Pass 2.1's corrections were
subsequently reviewed and published separately in commit
`2fa18040b3ab76ede82340a398570e16d88cbfad`. Pass 2.2's corrections (this update) are a further,
later, separate change on top of that commit, not part of either earlier commit.

This document, the seven CSV files under `docs/research/PHASE_10J/`, and
`docs/research/PHASE_10J/PASS_2_CHANGELOG.md` are the only output of this phase. They are
**research artifacts, not seed data**, and must never be imported into MongoDB or treated as
production-ready listings.

## 1. Executive summary

This pass did two genuinely useful things well, and left most of the brief's enormous research
surface for deliberate follow-up passes rather than faking completeness.

**Done thoroughly:** a from-source audit of the existing trip planner, itinerary generation, and
budget/transport calculation code (§6–§9) — this is precise and complete, because it is finite and
verifiable against the repository itself. **Done as a genuine first pass, not exhaustively:** real
public-source research into official tourism registers, one trade association, two competitors,
one accommodation property, and Pakistan's fuel-price regulator (§10–§13) — real findings, real
URLs, real evidence, but covering a small, honestly-bounded slice of the brief's full scope
(six provinces × dozens of localities × hotels × restaurants × operators × Instagram × ten
competitors). Doing that exhaustively with the same evidentiary standard would take many further
research sessions; attempting to shortcut it with invented records would violate the task's one
non-negotiable rule, so this pass stops where its real evidence stops.

The single most important concrete finding from the official-source research: Pakistan's
provincial tourism registers vary enormously in accessibility and quality — Punjab's register
(`dts.punjab.gov.pk`) is a strong, real, licence-numbered government source that is also honest
about licence expiry (§11.2); Gilgit-Baltistan's register was unreachable (HTTP 522) in this
session; Sindh's is blocked by an anti-bot challenge; KP has no public register, only a
licence-*application* portal; and no AJK or Balochistan online register could be located at all.
This unevenness is itself a first-class finding for the product's data-sourcing strategy, not a
gap to paper over.

## 2. Research scope and methodology

Public-source desk research (WebSearch) plus direct navigation of specific, named official and
commercial URLs using the project's existing Playwright MCP browser — the same tool already used
for this project's own Phase 10H/10I browser verification, pointed here at external sites instead
of the local dev server. Every factual claim below carries a source URL and an observation
timestamp (Pakistan local time, UTC+5, derived from the system clock at time of research:
**2026-12-12, afternoon/evening PKT**). No Instagram research, PDF extraction, or restaurant/menu
research was performed in this pass (§15 lists this explicitly).

## 3. Repository baseline

- Repository: `D:\Projects\explore-pakistan\explore-pakistan-`. Branch `master`, tracking
  `origin/main`. HEAD and `origin/main` both confirmed at `a27e01e45b390ec09b32bed44b0bdb294860aed2`
  at the start of this phase.
- Working tree: clean except the long-standing untracked `artifacts/` and `docs/PHASE_*_AUDIT.md`
  files, plus the new files this phase adds (`docs/PHASE_10J_RESEARCH.md`,
  `docs/research/PHASE_10J/*.csv`).
- No PDFs, brochures, quotations or supplier documents exist anywhere in the repository
  (`**/*.pdf` glob returned zero results) — §14's PDF-extraction task has nothing to extract from
  in this repository; this is reported honestly rather than assumed complete.

## 4. Phase 10I prerequisite status

`docs/PHASE_10I_AUDIT.md` exists and documents a completed full-system regression audit with a
**READY WITH CAVEATS** verdict (one Critical dependency finding, F-1, recommended before any
phase that adds financial/payment data handling). That audit was performed and reported in the
immediately preceding phase of this same work, but **you have not yet explicitly told me you've
reviewed and accepted it** — so per this brief's own instruction, I am reporting Phase 10I as
*completed but not yet confirmed-accepted by you*, not silently treating it as approved. One idle
peer Claude session (`explore-pakistan-52`) exists in this environment but was not running
anything at the time of this check — no concurrent Phase 10I (or other) process was found to be
active, so this research proceeded without restricting itself to read-only inspection beyond what
the brief required anyway (no application code was touched regardless).

## 5. Existing architecture and relevant reusable modules

Two parallel data layers exist in this codebase, and conflating them would be a mistake for
anyone building Phase 11 on top of this research:

1. **A static, hand-authored frontend dataset** (`src/data/destinations.js`, `src/data/packages.js`,
   `src/data/stories.js`, `src/data/taxonomy.js`) — bundled directly into the frontend, used by the
   rule-based quiz (`rankDestinations`), the local itinerary builder (`buildItinerary` in
   `src/utils/domain.js`), and the frontend's own `lowestPrice()`/package lookups. This is **not**
   the same data admins manage.
2. **A real MongoDB/Mongoose-backed layer** (`server/src/modules/destinations`,
   `server/src/modules/packages`, `server/src/modules/trips`) — the actual source of truth for
   anything created or edited through the admin dashboard, and the data the AI concierge's tools
   (`server/src/modules/concierge/tools/`) query live via `Destination.find(...)`.

Any future marketplace module (Properties, Restaurants, Suppliers, etc.) should extend the second
layer, not the first — the first is a legacy, pre-backend-migration artifact (explicitly documented
as such in the trip-service adapter's own comments, `src/services/api/trips.js` lines 1–18) that
the Trip/Destination/Package backend migration already deliberately left in place for the
rule-based concierge and quiz, not something to build new marketplace logic against.

## 6. Trip planner feature audit (from source, not from UI description)

Verified directly against `server/src/modules/trips/trip.model.js`,
`server/src/modules/trips/trip.controller.js`, `src/services/api/trips.js`, and the `TripEditor`
component in `src/main.jsx` (line ~3526 onward):

| Capability | Status | Evidence |
| --- | --- | --- |
| Create own trip | **Yes** | `POST /trips`, `createTrip()` |
| Choose start city | **Yes** (free-text `startCity` field, not validated against a list) | `trip.model.js` `startCity: String` |
| Set dates, group size, preferences, budget target | **Yes** | `startDate`, `groupSize`, `style`, `interests`, `budgetTarget` fields |
| Add multiple days | **Yes** | `setDays((days) => [...days, newDay()])`, `main.jsx` line 3615 |
| Select multiple destinations/stops per day | **Yes** | `stopSchema` allows up to 20 stops/day |
| Reorder stops within a day | **Yes** | `moveStop()`, `main.jsx` line 3555, using the shared `moveItem()` helper |
| Move a stop between days | **Yes** | `moveStopToDay()`, `main.jsx` line 3556 |
| Remove a stop | **Yes** | `removeStop()`, `main.jsx` line 3564 |
| Remove a day | **Not found in this audit** — "Add day" exists; no corresponding "Remove day" control was found in the grep/read performed this pass | Absence noted, not confirmed impossible — a targeted re-check of the full `TripEditor` render body would be needed to rule this out completely |
| Add notes (day-level and trip-level) | **Yes** | `daySchema.notes` (max 2000 chars), `tripSchema.notes` |
| Duplicate a trip | **Yes** | `POST /trips/:id/duplicate`, wired to a visible "Duplicate" button |
| Update / delete a trip | **Yes** | `PATCH`/`DELETE /trips/:id`; delete is a real hard delete server-side (`trip.model.js` comment, line 94-96) |
| Save as guest | **Yes** | localStorage-based local trip shape, same shape as the server's |
| Save as authenticated user | **Yes** | Persisted to MongoDB via the `Trip` model, scoped by `userId` |
| Import guest trips after registration | **Yes** | `POST /trips/import`, idempotent via a unique partial index on `{userId, sourceLocalId}` (`trip.model.js` lines 111-117) |
| Generate a draft via the concierge | **Yes** | `buildItinerary` tool, `server/src/modules/concierge/tools/itineraryTool.js`, backed by real `Destination.find()` queries, not fabricated content |
| Edit a generated itinerary manually | **Yes** (the concierge's output becomes an ordinary trip, editable the same way as any other) | Same `TripEditor` component handles both |
| Share / print / export | **Print only** — a dedicated `print-trip` CSS class and `window.print()` button exist (`main.jsx` lines 3587, 3748); no PDF export or shareable-link export was found | `shareOrCopy()` exists elsewhere in the app (destination/story pages) but was **not found wired into the trip editor** in this audit |

## 7. Itinerary generation algorithm audit — precise, not approximate

There are **two separate, independently-maintained** itinerary builders, confirmed identical in
logic by direct comparison:

- `src/utils/domain.js`'s `buildItinerary()` (frontend, rule-based, used by the local quiz/concierge
  fallback).
- `server/src/modules/concierge/tools/itineraryTool.js`'s `buildItinerary()` (backend, used by the
  AI concierge's tool-calling flow when Groq is configured).

Both:

- Distribute total days across selected destinations by **simple integer division**
  (`Math.floor(totalDays / destinations.length)`), giving the last destination any remainder days.
  This is a **heuristic**, not an optimizer and not an AI-generated route — the AI concierge
  (when available) decides *which destinations* to recommend, but the actual day-by-day split is
  this same fixed arithmetic rule in both the AI and non-AI paths.
- Use **only straight-line (haversine) distance** (`haversineKm()` / `straightLineKm()`, identical
  formula duplicated in both files) and only as a **threshold check** (`> 250km` in the frontend,
  same `250` constant in the backend's `LONG_JOURNEY_KM_THRESHOLD`) to decide *whether* to insert
  one extra, honestly-labeled "long journey" travel day — never as a claimed kilometre figure or
  driving duration shown to the user. The backend tool's own code comment is explicit about this
  distinction (`travelCities.js` lines 21-26).
- Do **not** use actual road routing, road-network data, or any routing API.
- Do **not** account for travel time between destinations beyond that one binary long/short check.
- Do **not** account for seasonal access, road closures, weather, or destination opening hours.
- Do **not** account for accommodation check-in/check-out times.
- Do **not** actively avoid backtracking — the order of destinations is whatever order the
  caller (user or AI) supplied; the algorithm does not reorder for route efficiency.

**Precise classification, per the brief's own request for precision:** this is a **content-
sequencing heuristic**, not a route optimizer and not an AI-generated route — even when the AI
concierge selects *which* destinations and in *what order* to recommend (a genuinely AI-influenced
decision), the mechanical day-count split and the long-journey-day insertion are both fixed,
non-AI, non-routing arithmetic, identical in both the manual quiz path and the AI concierge path.

## 8. Budget and transport calculation audit

From `calculateBudget()`/`tripBudget()` in `src/utils/domain.js` and the `Trip` model's `costs`
subdocument:

| Capability | Classification | Evidence |
| --- | --- | --- |
| Straight-line geographic distance | **Implemented and verified** | `haversineKm()`, used only for the quiz's proximity scoring and the long-journey-day threshold — never shown to the user as a transport cost input |
| Actual road-route distance | **Not implemented** | No routing API call anywhere in the codebase (confirmed by grep across `src/` and `server/src`) |
| Route duration | **Not implemented** | Same |
| Round-trip distance | **Not implemented** | Same |
| Multi-stop itinerary distance | **Not implemented** | Same |
| Fuel consumption calculation | **Not implemented** | Zero matches for `kmPerLitre`, mileage, or vehicle-efficiency terms anywhere in the codebase |
| Petrol/diesel cost calculation | **Not implemented** | Zero matches for `fuel`, `petrol`, `diesel` anywhere in `src/` or `server/src` outside this research document itself |
| Vehicle rental / driver cost calculation | **Not implemented** | Zero matches |
| Tolls and parking estimates | **Not implemented** | Zero matches |
| Per-person shared transport cost | **Manual input only** | The user types a single lump "Transport" PKR figure (`costs.transport`) which `calculateBudget()` then divides by `travellers` only as part of the final `perPerson` total — the division itself is implemented, but the transport figure feeding into it is entirely user-guessed, not calculated from any real distance or fuel data |

Room rates (`roomRate`), food (`foodPerPersonPerDay`), activities, and "other" are **all manual
numeric inputs the traveler types in** — none are pulled from any accommodation listing, menu, or
live rate. The only backend-sourced cost figure anywhere in the budget calculation is
`packages` — real, admin-managed `Package.pricePkr` values, multiplied by a user-chosen quantity.
Package price freshness is tracked only at the UI-copy level (the footer states prices were
"checked 27 Oct 2026" — a single global date, not a per-package dated observation field in the
schema). There is **no breakdown of cost per travel day or per destination** anywhere in the
budget output — `calculateBudget()` returns one flat set of category totals for the whole trip, not
a day-by-day or destination-by-destination breakdown.

**Recommended practical transport-calculation architecture** (research only, not implemented):
separate, composable pieces — (1) a road-route distance/duration lookup (see §9), (2) a fuel-
consumption estimate keyed to a vehicle-type assumption the user selects, (3) a dated fuel-price
lookup (see §9.1), (4) an optional toll/parking manual-or-estimated add-on, (5) an optional vehicle-
hire-plus-driver manual input for travelers not self-driving, (6) a final per-traveler division —
each stage independently labeled with its own confidence/estimate status, rather than one opaque
"Transport" number as today.

### 8.1 Fuel-price research

**Regulator confirmed, live, this session:** the **Oil and Gas Regulatory Authority (OGRA)**,
`https://ogra.org.pk/` — a real Pakistani federal government regulator (est. under the OGRA
Ordinance 2002), confirmed by direct navigation (not merely search results) on 2026-12-12. Its
`/price-publications` page publishes a **separate, dated, bilingual (EN/UR) PDF notification**
roughly every 1–4 days (confirmed: December 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 2026 all have their
own separate publication) — this directly supports, and was the model for, the dated fuel-price
observation schema recommended below. Secondary Pakistani news outlets (Dawn, ARY, pkrevenue.com,
Bol News) report petrol around PKR 315/litre and diesel in the PKR 332–337/litre range for early-
to-mid December 2026, but **these secondary figures conflicted with each other on the exact prior
diesel price** (see `source_register.csv` SRC-002) — consistent with the brief's own warning that
competing claims must be preserved separately, not arbitrarily resolved. **The exact current PKR
figure was not independently transcribed from OGRA's own PDF in this pass** — only the regulator's
identity, domain, and publication cadence were confirmed directly; a future pass should open the
actual dated PDF to extract and cite the precise figure rather than relying on secondary reporting.

Prices are set **nationally** by OGRA/the Finance Division (not independently confirmed whether any
regional/product variation exists beyond fuel type — not established this pass), change frequently
(near-daily in December 2026, per the publication list above), and OGRA's own historical
publication archive (visible on the same page, going back through November, October, and earlier
2026 months) demonstrates that **a historical price record can be maintained** by simply treating
each dated publication as one immutable observation.

**Recommended fuel-price data model** (never hard-code a figure; every observation needs a date and
a source):

```text
FuelPriceObservation
  fuelType          ("petrol" | "diesel" | "kerosene" | ...)
  pricePerLitre      number
  currency           "PKR"
  applicableRegion    string | null   (not established this pass whether regional variation exists)
  effectiveFrom       date            (matches OGRA's own "Effective Dated" PDF title)
  effectiveUntil      date | null     (the next observation's effectiveFrom, once known)
  sourceUrl           string          (the specific dated PDF URL, not just the index page)
  observedAt           datetime        (when this project recorded it)
  verificationStatus   ("official_source_pdf_read" | "secondary_source_only" | "unverified")
```

A fuel price must never be described as "current" in the product without a dated
`FuelPriceObservation` behind it, consistent with the brief's own rule.

### 8.2 Routing-provider research (desk research only — nothing enabled, no key created)

- **Google Routes API**: pay-as-you-go, billed per request feature used across Essentials/Pro/
  Enterprise SKUs; a previously-available $200/month credit was reportedly removed March 1, 2025
  (per a secondary blog source, not independently confirmed against Google's own pricing page in
  this pass). The project already has a working Google Maps JavaScript API integration and API key
  (Phase 10H), but **enabling Routes/Directions is a separate, additional billable service** —
  nothing about the existing Maps key automatically includes it.
- **OSRM (Open Source Routing Machine)**: free, self-hosted, BSD-licensed; built on OpenStreetMap
  data. No Pakistan-specific coverage or quality comparison could be confirmed in this pass —
  one secondary source claims OSRM's hosted demo server focuses on Europe with "limited" coverage
  elsewhere, while the OSM wiki describes worldwide car-profile coverage; this is an unresolved
  conflict, not a settled fact, and the practical answer depends on how well OSM itself is mapped
  in rural Gilgit-Baltistan/Chitral/AJK specifically — untested this pass.
- **Recommendation**: treat road-route distance/duration as a **separate, explicitly-costed future
  decision**, not an assumed free extension of the existing Maps setup. A reasonable sequencing:
  prototype against OSRM's free public demo server (acceptable for development/testing only, not
  for production load per its own usage policy) to validate whether Pakistan's OSM road coverage is
  good enough for the target rural destinations; only then decide whether Google's paid Routes API
  is worth enabling for production.

## 9. Official provincial tourism-source audit

Full per-source detail, including exact accessibility results and URLs, is in
`docs/research/PHASE_10J/source_register.csv`. Summary:

| Province/region | Official source checked | Result |
| --- | --- | --- |
| Gilgit-Baltistan | `dtsgb.gog.pk` (homepage + `/directory/hotels`) | **Inaccessible** — HTTP 522 (Cloudflare timeout) on both URLs at time of inspection |
| Punjab | `dts.punjab.gov.pk/registered-hotels` | **Accessible, strong source** — real, paginated, licence-numbered hotel register by district |
| Punjab | `dts.punjab.gov.pk/index.php/travel-agencies` | **Accessible, strong source** — real register with CNIC, licence number, and a **Renewal-Upto date + Current Status** field, several already past-expiry in the sample observed |
| Khyber Pakhtunkhwa | `business.kp.gov.pk` | **Accessible but not fit for purpose** — a licence-*application* portal (Asaan Karobar/DASTAK), not a public register of already-licensed businesses |
| Sindh | `sindhdts.gos.pk/verify/` | **Blocked** — HTTP 403 behind a Cloudflare bot-check; not bypassed, per the brief's own restriction |
| Azad Jammu & Kashmir | `ajktourism.gov.pk` (named only in a secondary source) | **Not independently accessed**; legal basis (AJK Hotels and Restaurants Act 2021) corroborated via the Act text itself |
| Balochistan | none located | **No official source found** this pass; only commercial OTA listings exist |
| National/industry | `pato.org.pk/members-directory` (PATO) | **Accessible, strong source** — real, named tour operators with cross-referenced DTS licence numbers, contact details, and addresses |

**Explicit methodological note, as the brief requires:** PATO membership was never treated as
government licensing — each PATO entry's "DTS Licence No." was recorded exactly as PATO itself
states it, labeled `not-independently-verified`, because the one government register that could
have cross-checked it (GB's DTS site) was inaccessible this pass. A business-portal licence
*category* (KP's "Tourism Authority - CTA (5)") was likewise never treated as proof that any
individual business is actually licensed — it is recorded as a licence-application mechanism, not
a public, searchable register of already-licensed businesses.

## 10. Accommodation market research (first-pass, one property)

One real, multi-source-corroborated property was researched in depth to establish the methodology
(full detail in `accommodation_rates.csv`, `supplier_leads.csv` SUP-010): **Hunza Serena Inn**,
Karimabad, part of the Serena Hotels Pakistan chain. The chain's own official site
(`serenahotels.com`) was confirmed live and real (its booking widget correctly defaulted to the
actual current date), but the specific property page was **not located** in this pass — so no
`property_published_rate` could be captured. Instead, two distinct, separately-labeled, lower-
confidence rate categories were recorded: an `operator_package_allocation` (Apricot Tours' quoted
room rates, PKR 12,000–17,000/night across standard/deluxe/single/double) and an
`external_platform_rate` (an OTA's "$95/night" figure) — **these were never merged or treated as
the hotel's own rate**, and they visibly conflict with each other in currency and amount, which is
recorded as an open discrepancy rather than resolved by guessing.

No other accommodation property was researched to this depth in this pass. Section 6 of the brief
(the full accommodation-catalogue build-out across dozens of named localities) is explicitly
**not completed** — see §15.

## 11. Restaurant and food research

**Not performed in this pass.** `restaurant_menus.csv` contains headers and an explicit note only.
No restaurant name, menu item, or price should be treated as researched for this phase.

## 12. Tour operators and supplier research

Nine real, named tour operators were found via the PATO member directory, each with a stated DTS
licence number, contact details, and address — full records in `supplier_leads.csv` (SUP-001
through SUP-010, SUP-010 being the one accommodation entry). Six are Skardu-based, two Gilgit-based,
one Hunza/Karimabad-based. **None were contacted**, per the brief's explicit prohibition. Two open
data-quality flags were recorded rather than silently resolved: SUP-006/SUP-007 have very similar
names and addresses (possible related entities, not merged); SUP-009's listed website domain does
not obviously match its business name (flagged, not resolved).

No operator's own published package price, itinerary, or quotation document was captured this pass
— `tour_quotations.csv` contains headers and an explicit note only, because visiting far enough into
each operator's own site to find a genuine, dated, priced package (without actually contacting them)
was not completed within this pass's time budget.

## 13. Instagram and social-profile discovery

**Not performed in this pass.** No Instagram search, profile inspection, or hashtag research was
conducted. This is the largest single piece of the brief (§4.4, §4.5, §9) left for a dedicated
follow-up pass, given Instagram research specifically requires careful, slow, one-profile-at-a-time
manual inspection to meet the brief's own evidentiary bar — it cannot be meaningfully compressed
into the remaining budget of this pass without either being superficial or risking exactly the kind
of unverified-profile-as-fact conflation the brief explicitly warns against.

## 14. Existing PDF and quotation extraction

Not applicable in either pass — confirmed via a repository-wide `**/*.pdf` glob, re-run in Pass 2,
that **no PDF files exist anywhere in this repository**. The Pass 2 brief states the user separately
possesses PDF quotations/brochures covering Kashmir, Gilgit-Baltistan, Swat, Kalam and other
northern destinations; per the brief's own instruction, this research did **not** scan unrelated
personal folders or private files indiscriminately — only the repository itself (and no other
designated research-input location, since none was named) was searched, and found empty both
times. **This is stated honestly: no PDF has been reviewed in either pass, because none has been
supplied anywhere this research was permitted to look.** If the user wants this content
incorporated, it needs to be placed in the repository (or a location this research is explicitly
pointed to) for a future pass to read.

## 15. Competitor feature comparison

Full detail in `competitor_matrix.csv`. Two Pakistani competitors were actually visited and their
homepage content read this pass: **bookme.pk** (primarily bus/flight/event e-ticketing, branded
"Pakistan's #1 E Ticketing Platform") and **findmyadventure.pk** (a curated Pakistan tours/treks/
activities marketplace, explicitly "curated, not scraped," PKR pricing shown upfront, booking by
phone/WhatsApp rather than advertised online payment). The remaining named competitors
(Sastaticket, TripMarshals, Bookin, PakHotels) and the international benchmarks (Booking.com,
Airbnb, Agoda, Expedia, GetYourGuide, TripAdvisor) were **not visited this pass** and are recorded
as `not-checked-this-pass` rather than assumed to have or lack any feature.

**Single most useful finding**: FindMyAdventure.pk — the closest same-market competitor to Explore
Pakistan's own stated direction found this pass — does not itself advertise live online payment for
tours either; it uses the same phone/WhatsApp enquiry model this project's existing booking-inquiry
feature already follows. This suggests Explore Pakistan's current enquiry-based approach is
market-consistent, not obviously behind, at least relative to this one competitor.

## 16. Booking and integration opportunities

Not independently researched this pass beyond the desk-research routing-provider comparison in
§8.2. Booking.com's Demand API and Expedia's Rapid API (named in the brief) were not investigated —
no documentation page for either was fetched this pass. This is flagged as outstanding, not
assumed favorable or unfavorable.

## 17. Source provenance, reliability and publication policy (design recommendation)

This section is a design recommendation, grounded in what this pass's own research actually
needed, not a generic enterprise framework. Every field named in the brief's §12 (source category,
identity status, registration status, commercial-information status, relationship status, pricing
freshness, duplicate detection, publication policy) is sound and directly informed by concrete
friction points hit in this very pass:

- **Identity status** needed a `"conflicting information"` value in practice — SUP-006/SUP-007's
  near-duplicate names and SUP-009's mismatched domain are exactly that case, captured honestly
  rather than merged or dropped.
- **Registration status** needed an `"unable to verify"` value in practice — every PATO-sourced DTS
  licence number in this pass falls here, because the one government register that could confirm
  it (GB's DTS site) was unreachable.
- **Commercial-information status** needed the exact category split the brief proposes —
  `operator_package_allocation` vs. `external_platform_rate` vs. `price_not_found` were all used
  for real, in the same single property (Hunza Serena Inn), in this pass.
- **Relationship status**: every single supplier record produced this pass sits at "research lead"
  or "publicly listed business" — none reached "contact details checked," let alone "supplier has
  agreed to participate" or "authorized partner." No record in `supplier_leads.csv` should be
  displayed publicly as an Explore Pakistan partner on this evidence alone.

Recommended immediate next step for this policy (not implemented now): add exactly these status
enums as a shared schema fragment, reused across every future Property/Restaurant/Supplier model,
so the distinction is structurally enforced rather than left to admin discipline.

## 18. Destination-by-destination coverage and launch-cluster recommendation

Full counts in `destination_coverage.csv`. Based strictly on what this pass actually found (not on
assumption or preference):

- **Gilgit-Baltistan (Hunza/Karimabad, Skardu, Gilgit)**: the only region with *any* real,
  multi-record supplier evidence this pass — 10 named, addressed, contactable records across
  accommodation and tour operators, cross-referenced against a national trade association plus one
  confirmed-real hotel chain. Classified **moderate coverage** (not "strong," because the one local
  government register that would corroborate licence currency was inaccessible, and zero restaurant
  records exist).
- **Punjab**: classified **moderate-potential-not-yet-realized** — the underlying government source
  (Punjab DTS) is demonstrably strong and accessible, but this pass did not yet extract actual
  Lahore/Murree-area records from it.
- **Khyber Pakhtunkhwa, Azad Jammu & Kashmir, Sindh, Balochistan**: all classified **insufficient
  reliable data this pass** — honestly, not because these regions lack real tourism businesses
  (they obviously do not), but because this pass did not reach them.

**Recommended initial launch cluster: Gilgit-Baltistan (Hunza → Karimabad → Skardu → Gilgit).** This
is the only region where this pass actually produced named, addressed, cross-referenced supplier
records with government licence numbers (however currently-unverifiable) rather than zero records
or a blocked/unreachable source. This mirrors, rather than coincidentally matches, the project's own
existing destination data concentration in this region. It is not recommended because of a general
belief that Hunza is popular — it is recommended because it is the one region this specific research
pass can actually back with real evidence.

## 19. Future marketplace architecture (conceptual, not implemented)

The brief's own proposed structure (Destination → Properties/Restaurants/Experiences,
Supplier → Properties/Restaurants/Tours/Experiences, Trip → Days/Stops/SelectedProperties/
TransportLegs/CostBreakdown, SourceEvidence → BusinessIdentityEvidence/PriceObservations/
LicenceEvidence) is sound and fits cleanly alongside the existing architecture described in §5:

- `Property`, `Restaurant`, `Supplier`, `Experience` would each be new top-level Mongoose
  collections (not subdocuments of `Destination`), each carrying a `destinationSlug` reference the
  same way `Trip.stops` already does — reusing the exact pattern `trip.model.js` already
  established for denormalized-name-snapshot-plus-real-reference safety.
- `SourceEvidence` (as its own embedded array on each supplier-ish document, not a separate
  collection, given how tightly coupled an observation is to the specific property/rate/licence
  claim it supports) should carry exactly the fields this pass's own CSVs already use in practice:
  `sourceType`, `sourceUrl`, `observedAt`, `verificationStatus`, `publicationStatus`.
  This pass's CSV columns are effectively a working draft of that schema, proven against real data
  rather than designed in the abstract.
- `Trip.CostBreakdown` should separate route distance/duration, fuel consumption, fuel price,
  tolls/parking, and vehicle-hire-plus-driver into distinct fields (per §8's recommended
  architecture), rather than the single opaque `costs.transport` number the schema has today.
- None of this should touch the existing `Destination`/`Package`/`Trip` models' current fields —
  only add new, separate collections and new optional fields, exactly as the brief requires
  ("extend... without breaking existing behavior").

## 20. Prioritized product gaps (from this pass's own evidence only)

1. **No road-route distance/duration/fuel/toll calculation anywhere** — confirmed by exhaustive
   grep, not assumption (§8).
2. **No per-day or per-destination cost breakdown** — confirmed from `calculateBudget()`'s actual
   return shape (§8).
3. **No supplier/accommodation/restaurant data model at all yet** — confirmed by the absence of any
   such Mongoose module in `server/src/modules/`.
4. **Punjab's own government tourism register is a strong, underused resource** this project has
   not yet tapped — a genuine opportunity, not just a gap.
5. **Several provinces (Sindh, KP, AJK, Balochistan) currently have no accessible official register
   at all** — a real constraint on how quickly a government-verified directory can be built
   nationwide, not something more research alone will fix.

## 21. Recommended implementation roadmap (research-informed, not a commitment)

1. Build the `SourceEvidence`/verification-status schema fragment first (§17), before any
   `Property`/`Restaurant`/`Supplier` model — so every record created from day one carries honest
   provenance instead of retrofitting it later.
2. Launch the Gilgit-Baltistan cluster first (§18), starting from the ten real leads this pass
   already produced, each requiring direct-contact verification before any public display.
3. Build the transport-cost architecture (§8/§8.2) as a separate module from the supplier work above
   — it has no dependency on supplier data and could reasonably be built in parallel.
4. Schedule dedicated follow-up research passes for: restaurant/menu research (§11), Instagram
   discovery (§13), the remaining five provinces' official sources, and a deeper competitor/booking-
   integration audit (§15, §16) — each is large enough to deserve its own focused pass rather than
   being compressed into this one.
5. Do not build a payment/booking-confirmation feature (Phase 11's likely next step, per the
   existing roadmap naming) until F-1 from the Phase 10I audit (the `mongodb` driver dependency
   vulnerability) has been addressed, consistent with that audit's own recommendation.

## 22. Risks, limitations and unknowns

- Fuel-price figures quoted in secondary sources were not cross-checked against OGRA's own PDF text
  in this pass (§8.1) — treat the regulator identity and publication cadence as confirmed, but not
  any specific PKR figure, as fully verified.
- GB's and Sindh's official tourism registers were inaccessible/blocked this pass — this may be
  transient (server downtime, temporary bot-protection) rather than permanent; worth retrying on a
  different day before concluding they are unusable long-term.
- All PATO-sourced DTS licence numbers are recorded as stated by PATO, not independently confirmed
  against a government register.
- No destination outside Gilgit-Baltistan has any real supplier-level evidence from this pass at
  all — this reflects this pass's own limited scope, not an actual absence of real businesses in
  those regions.

## 23. Explicit list of data that could not be verified

- Any specific current PKR fuel price (regulator and cadence confirmed; exact figure not
  independently read from the primary PDF).
- Hunza Serena Inn's own official room rate (chain site confirmed real; specific property page and
  rate not located).
- Current validity of any PATO-stated DTS licence number (the one register that could confirm this,
  GB's DTS site, was unreachable).
- Whether SUP-006 and SUP-007 are the same business or two distinct businesses at the same address.
- Whether SUP-009's listed website domain actually belongs to "Alpine Adventure Guides."
- Any restaurant, menu, Instagram profile, AJK/Balochistan/Sindh/KP supplier, or specific tour
  quotation — none were researched this pass; none should be assumed to not exist.

## 24. Final summary — Pass 1 snapshot — superseded by the updated Pass 2.1 summary in §25

*(This section is preserved exactly as Pass 1 wrote it, for historical context. Its counts are
outdated — see §25 for the current position.)*

1. Repository/Git baseline: `master`/`origin/main` both at `a27e01e`, clean working tree.
2. Phase 10I: audit completed (READY WITH CAVEATS verdict) but not yet confirmed as reviewed/
   accepted by you.
3. Accommodation leads researched: **1** (Hunza Serena Inn).
4. With credible identity evidence: **1** (multi-source corroborated).
5. With government registration evidence: **0** (the property is well-known and part of a real
   chain, but no government hotel-register entry was independently located for it this pass).
6. With public contacts: **0** (property-specific; the chain's general office contact was
   confirmed, not the property's own).
7. With traceable room rates: **1**, but only at `operator_package_allocation`/
   `external_platform_rate` confidence, never `property_published_rate`.
8. With usable direct booking links: **0** confirmed (OTA listing pages exist; no official direct
   booking link for this specific property was confirmed).
9. Restaurant leads: **0**.
10. Usable public menus: **0**.
11. Real tour operators: **9** (all Gilgit-Baltistan-based, PATO-sourced).
12. Sourced package quotations: **0**.
13. Instagram profiles researched: **0**.
14. Public supplier websites researched: **9 named** (not all website URLs independently loaded;
    see `supplier_leads.csv` for which were and weren't).
15. Localities with meaningful evidence: **3** (Hunza/Karimabad, Skardu, Gilgit) — all Gilgit-
    Baltistan.
16. Competitor platforms actually visited: **2** (bookme.pk, findmyadventure.pk); **4 more named but
    not visited this pass** (Sastaticket, TripMarshals, Bookin, PakHotels); international
    benchmarks **not visited this pass**.
17. Existing trip-planner capabilities verified: **16 of 17** listed items confirmed directly from
    source (§6); 1 ("remove a day") not confirmed either way.
18. Missing route/fuel/cost capabilities: road-route distance, duration, fuel consumption, fuel
    price lookup, tolls/parking, vehicle-hire/driver cost, per-day/per-destination cost breakdown —
    **all confirmed not implemented**, none partially implemented.
19. Recommended initial launch destination: **Hunza/Karimabad, Gilgit-Baltistan** (§18).
20. Recommended next step: **a dedicated review of this research pass, followed by scheduled
    follow-up research passes for the sections explicitly marked not-performed in §15 of this
    document** (restaurants, Instagram, the remaining provinces, deeper competitor/booking-
    integration audit) — **not** immediate marketplace implementation, per this phase's own stop
    condition.

## 25. Pass 2 summary — Supplier Research Expansion, Data Validation & Market Verification

Full detail in `docs/research/PHASE_10J/PASS_2_CHANGELOG.md`. Headline results:

- **All seven CSV files now parse correctly** with a real CSV parser (Python's `csv` module):
  zero header/row field-count mismatches, zero duplicate identifiers, zero orphaned
  `accommodation_rates.csv → supplier_leads.csv` references. Several Pass 1 rows had unquoted
  commas or missing fields that silently shifted later columns — all identified and fixed without
  changing any factual content, per the brief's explicit instruction.
- **Factual corrections**: the "six CSV files" wording error (line 8, above) corrected to seven;
  `destination_coverage.csv`'s Skardu operator count corrected from a self-contradictory 5 to the
  actually-listed 6.
- **New official source investigated and verified**: the GB Tourism Department's e-tourism portal
  (`e-tourism.visitgilgitbaltistan.gov.pk`) was confirmed genuinely official (GB Secretariat
  address, `gbit.gov.pk` cross-link, cross-reference to the known `dtsgb.gog.pk` register) — but
  its hotels-and-resorts and tour-operators directories were found non-functional/empty on three
  separate checks, so none of the ten named lead properties in the Pass 2 brief could be verified
  through it this pass.
- **Hunza Serena Hotel (SUP-010; called "Hunza Serena Inn" in Pass 2 — corrected in Pass 2.1, see
  below) evidence substantially strengthened**: a real official property page
  (`serenahotels.com/hunza`, correcting a wrong guessed path from Pass 1), real property-level
  contact (phone, email, address), a real official Instagram, and a real official Amadeus/
  TravelClick reservation engine were all confirmed. The property's own official **rate** remains
  unobserved (`ACC-006` stays `price_not_found`) — the reservation engine's date-selection step was
  reached but deliberately not completed, to avoid crossing from page-viewing into reservation-
  engine use.
- **Instagram research performed for the first time**: `site:instagram.com` search-engine queries
  returned zero results in this environment; direct navigation to a known profile and one hashtag
  page worked and yielded one new, real, cross-corroborated lead — Trip Tasia Travels (SUP-011), a
  general Islamabad travel agency that markets Northern Pakistan. A second hashtag page immediately
  hit Instagram's login wall and was not pushed further, per the brief's restriction.
- **Restaurant research performed for the first time**: Cafe De Hunza (Karimabad, est. 1998,
  still family-run) added with three real PKR shop-product prices and a real dine-in menu item
  list that explicitly has no published prices — both facts preserved separately, never conflated.
  An attempted Skardu-restaurant verification via Foodpanda caught one real mislocation (a
  Baltistan-named restaurant actually based in Rawalpindi).
- **Competitor research expanded**: sastaticket.pk, tripmarshals.com and bookin.pk were visited and
  verified live. tripmarshals.com is the closest structural match yet found to Explore Pakistan's
  own intended marketplace model (multi-operator comparison, visible supplier onboarding, real
  upfront prices). Booking.com's Demand API was confirmed gated behind a Managed Affiliate Partner
  contract — public documentation does not itself grant access.
- **Not advanced this pass** (honestly reported, not fabricated): the ten named GB e-tourism lead
  properties, PATO operator re-verification (SUP-001–009), tour-quotation capture, restaurant
  research outside GB, international-benchmark re-verification beyond the one API-prerequisites
  check, and most `destination_coverage.csv` rows outside Hunza/Skardu.

### Updated record counts (recomputed from the CSVs after Pass 2.2 — current, authoritative; supersedes §24 and all earlier-pass figures above where they differ)

Recomputed directly from the seven CSV files with Python's `csv` module as of Pass 2.2:

- Supplier leads: **11** (was 10 after Pass 1) — added SUP-011 (Trip Tasia Travels) in Pass 2.
- Source register entries: **22** (was 14 after Pass 1, 20 after Pass 2, 21 after Pass 2.1) — Pass 2
  added SRC-015 through SRC-020; Pass 2.1 added SRC-021 (Trip Tasia Travels' own website); Pass 2.2
  added SRC-022 (Cafe De Hunza's own website).
- Restaurant records: **4 real rows / 1 distinct business**, plus **1** explanatory NOTE row (was 0
  real rows after Pass 1; the file briefly held 2 NOTE rows mid-Pass-2 before Pass 2.1 removed the
  stale duplicate).
- Accommodation rate rows: **6** (unchanged throughout); still 1 `price_not_found` row for the
  property's own official rate (`ACC-006`).
- Competitor matrix feature rows: **9** (was 7 after Pass 1).
- Tour quotations: **0** actual quotations, plus **1** explanatory NOTE row (unchanged — not in
  scope for Pass 2.2).
- Instagram evidence inspected: **one** confirmed official business profile (`@hunzaserenahotel`,
  linked directly from the Hunza Serena Hotel's own official website) **and one** Instagram
  **hashtag discovery page** (the `#HunzaValley` tag page) on which the handle `triptasiatravel`
  was observed authoring the top post — corrected terminology, Pass 2.2/Pass 3: the hashtag
  discovery page is **not** a business profile and is never described as one; the `triptasiatravel`
  handle itself remains a discovered-but-**not-independently-verified** lead, per SUP-011's record
  in `supplier_leads.csv`. Was 0 after Pass 1.
- Competitor platforms actually visited: **5** total across Pass 1 + Pass 2 (bookme.pk,
  findmyadventure.pk, sastaticket.pk, tripmarshals.com, bookin.pk); PakHotels and all international
  benchmarks beyond the one Booking.com API check remain not visited. TripMarshals' booking-model
  description was corrected in Pass 2.1 (see below) — it remains visited and verified live, only
  the earlier description of its booking flow was inaccurate.
- Recommended launch cluster: **unchanged across all four passes — Gilgit-Baltistan
  (Hunza → Karimabad → Skardu → Gilgit)** remains the strongest evidence-backed cluster. Pass 2
  deepened (did not broaden) this conclusion; Pass 2.1 and Pass 2.2 made no new evidentiary claims
  that would change it — both were data-hygiene/provenance corrections, not new research findings.

### Pass 2.1 — post-publication data and documentation corrections

Performed after an independent review of the published Pass 2 deliverables (commit `ad13412`).
Full detail in `docs/research/PHASE_10J/PASS_2_CHANGELOG.md`'s "Pass 2.1" section. Summary:

1. **`restaurant_menus.csv` duplicate/stale NOTE removed.** The file had two `NOTE` rows: a stale
   Pass-1 one incorrectly still claiming zero restaurant research (no longer true after Pass 2 added
   Cafe De Hunza), and an accurate Pass-2 one. The stale row was removed; the accurate one was kept
   and clarified to explicitly separate Cafe De Hunza's three real shop-product prices from its
   dine-in menu item list, which has no published prices.
2. **Trip Tasia Travels (SUP-011) location/identifier corrected.** Its province/district fields had
   incorrectly nested Islamabad Capital Territory inside "Punjab." Corrected to
   `province=Islamabad Capital Territory, district=Islamabad`. Its `destination_identifier` field
   held an explanatory sentence instead of a valid identifier; corrected to `islamabad`, an
   existing destination id already used elsewhere in the project (`src/data/destinations.js`). The
   business remains explicitly documented as a general Islamabad-based travel agency that markets
   Northern Pakistan destinations, not a GB-based operator.
3. **Missing source-register entry added.** Trip Tasia's own website (`triptasiatravels.com`) was
   used as corroborating evidence in `supplier_leads.csv` but had no source-register entry of its
   own. Re-opened and reconfirmed live; added as `SRC-021` (`official_business_website` category);
   referenced from `SUP-011.source_references` alongside the existing Instagram source.
4. **Hunza Serena property's canonical name corrected.** The official property page
   (`serenahotels.com/hunza`) was reopened and its title tag, `<h1>`, and booking widget all
   confirmed the official name is **Hunza Serena Hotel**, not "Hunza Serena Inn." `SUP-010`'s
   `canonical_business_name` was corrected accordingly, with "Hunza Serena Inn" preserved and
   explicitly labeled as the alias name used by Apricot Tours and OTA listings (never a separate
   property). `accommodation_rates.csv` rows ACC-001 through ACC-005 (all Apricot/OTA-sourced) keep
   "Hunza Serena Inn" in `property_name`, now annotated as the source's own alias name; ACC-006 (the
   row for the property's own official rate, still `price_not_found`) was updated to the corrected
   official name. No second property record was created; `SUP-010` and `ACC-001`–`ACC-006` IDs are
   unchanged. `destination_coverage.csv`'s Hunza note was updated with the same clarification.
5. **TripMarshals booking-model description corrected.** Pass 2's description ("compares and refers
   to the operator's own site") was inaccurate. Re-inspection found: "View trip" links stay on
   `tripmarshals.com` itself; a specific trip page (Chogori Adventure's K2 Base Camp trek) has a
   "Reserve N seat(s)" link hosted directly on tripmarshals.com, which redirects to a sign-in page
   before showing any booking form. Per this research's restriction on creating accounts, the flow
   was not followed past sign-in. Corrected finding: TripMarshals runs an in-platform,
   account-gated booking-request flow — whether it itself collects payment, merely forwards a
   request to the operator, or something else, **remains unknown and is not assumed either way**.
6. **Unsupported "established, successful norm" claim corrected.** A Pass 2 sentence claimed
   visible upfront pricing was an "established, successful norm" in this market segment — the
   research only supports that the pattern is *observed*, not that it is commercially successful or
   market-wide adopted. Corrected to: "Observed competitive pattern: relevant Pakistani travel
   platforms display upfront prices for at least some products."
7. **Report and changelog publication-status corrected** (this document and
   `PASS_2_CHANGELOG.md`): both previously said all Pass 2 work remained local and uncommitted. That
   was true at Pass 2's own stop condition but is no longer true — the eight intended Pass 2 files
   were subsequently published in commit `ad13412ed6b1c0da60fb547dc388bbd1bea5f91e`. Both documents
   now distinguish the original stop condition from the later publication, and identify Pass 2.1 as
   a separate, subsequent corrective change on top of that commit.

**Unresolved after Pass 2.1** (honestly reported, not resolved by assumption): whether TripMarshals
itself collects payment past its sign-in wall; whether SUP-006/SUP-007 are related businesses;
whether SUP-009's listed domain belongs to it; the ten named GB e-tourism lead properties; PATO
operator re-verification (SUP-001–009); tour-quotation capture; restaurant research outside GB;
and most `destination_coverage.csv` rows outside Hunza/Skardu. None of these required an additional
file beyond the eight already in scope, so none triggered a scope-expansion stop.

### Pass 2.2 — final structured-data hygiene corrections

A small, narrowly-scoped data-hygiene pass (**not** a new supplier-research campaign) performed
after a further independent review of the published Pass 2.1 deliverables (commit `2fa1804`). Full
detail in `docs/research/PHASE_10J/PASS_2_CHANGELOG.md`'s "Pass 2.2" section. Summary:

1. **Clean canonical name for SUP-010.** `canonical_business_name` had explanatory prose embedded
   in it (an invalid structured-data value). Corrected to exactly `Hunza Serena Hotel`; the
   explanation of the Hunza Serena Inn alias was moved into `confidence_and_limitations`. The same
   facts are preserved: official name Hunza Serena Hotel, alias Hunza Serena Inn (used by Apricot
   Tours and some OTA listings), both referring to the same property, one supplier ID (`SUP-010`),
   no second record created.
2. **Clean source-specific property names in `accommodation_rates.csv`.** ACC-001 through ACC-005
   (Apricot Tours/OTA observations) now carry the clean source-specific name `Hunza Serena Inn` in
   `property_name`, with the alias explanation moved into `publication_eligibility`. ACC-006 (the
   property's own official rate, still `price_not_found`) carries the clean official name `Hunza
   Serena Hotel`. No rate amounts, currencies, occupancy, room types, rate basis, source URLs, rate
   classifications, availability statuses, confidence levels, or rate IDs were altered.
3. **SRC-020 added to SUP-010's source references.** SUP-010 already relied on the property's
   official Instagram (which has its own source-register entry, `SRC-020`) but had not cited it;
   added. All existing source references (SRC-014, SRC-017, SRC-018) were preserved.
4. **SUP-011's social-profile field corrected.** It previously held the Instagram *hashtag
   discovery page* URL (`.../explore/tags/hunzavalley/`) presented as if it were Trip Tasia's own
   profile — it is not. Corrected `public_social_profile` to `not-independently-verified-profile`;
   the discovered-but-unverified handle (`triptasiatravel`) is preserved in `identity_evidence`
   with an explicit statement that the actual profile page was never opened or verified. `SRC-019`
   (the actual discovery evidence) and `SRC-021` (the business's own website) remain referenced.
   Location, district, destination identifier and contact information were left unchanged, since no
   concrete inconsistency was found in them this pass.
5. **Cafe De Hunza's website added to the source register.** Its four restaurant records
   (`RST-001-1` through `RST-001-4`, unchanged) relied on `cafedehunza.com` without a dedicated
   source-register entry. Re-opened and reconfirmed live; added as `SRC-022`
   (`official_business_website`), describing business identity, the three published shop-product
   prices, and the dine-in menu's explicit absence of published prices — without inferring that the
   shop prices are meal prices or that the website establishes current dine-in availability. The
   `restaurant_menus.csv` NOTE row now references `SRC-022`.
6. **Hunza/Skardu/Gilgit operator counts corrected in `destination_coverage.csv`.** The Hunza row
   had said `operators_found = 4` while its own notes listed five supplier IDs (SUP-001, SUP-003,
   SUP-004, SUP-002, SUP-005) — an internal inconsistency. A new counting rule was adopted and
   documented: **`operators_found` counts the unique supplier records whose recorded primary
   business locality/address belongs to that coverage row** — not suppliers that merely serve,
   market, or operate tours to a destination. Applying this rule to the actual supplier records:
   Hunza/Karimabad → **1** (SUP-004 only); Skardu → **6** (SUP-002, SUP-005, SUP-006, SUP-007,
   SUP-008, SUP-009 — unchanged, was already correctly counted this way); Gilgit (city) → **2**
   (SUP-001, SUP-003 — unchanged). The contradictory wording in the Hunza row suggesting
   Skardu-addressed operators were somehow counted under Hunza was removed. This correction does
   **not** claim these operators serve only their recorded locality — their actual service areas
   remain unestablished by this research.
7. **SUP-010's registration-status assumption corrected.** `government_registration_evidence` had
   read `not-applicable-for-a-well-known-chain-property` and `licence_status` read `not-applicable`
   — an unsupported legal assumption that chain affiliation exempts a property from registration
   requirements. Corrected both to `not-independently-verified` / `not-checked`. The property is
   **not** asserted to be either licensed or unlicensed — only that its registration status was not
   independently checked in any pass. Its strong identity corroboration and official contact details
   are unaffected and unchanged.
8. **Validation**: all seven CSVs re-parsed with Python's `csv` module — zero field-count
   mismatches, zero duplicate IDs, all supplier `source_references` resolve to existing source IDs,
   all `accommodation_rates.csv` property identifiers resolve, SUP-010 confirmed referencing
   SRC-020, SUP-011 confirmed referencing SRC-019 and SRC-021, Cafe De Hunza confirmed registered
   under SRC-022, and all `property_name`/`canonical_business_name` fields confirmed to contain
   clean names only (verified programmatically, not just by eye).

**Unresolved after Pass 2.2** (unchanged from Pass 2.1, honestly carried forward — none of these
were in this pass's scope): whether TripMarshals itself collects payment past its sign-in wall;
SUP-006/SUP-007's possible-duplicate relationship; SUP-009's website/name mismatch; the ten named
GB e-tourism lead properties; PATO operator re-verification (SUP-001–009) — **explicitly deferred
to the next, separate research pass, not started here**; tour-quotation capture; restaurant
research outside GB; and most `destination_coverage.csv` rows outside Hunza/Skardu/Gilgit.

## 26. Pass 3 — PATO Operator Re-verification

**Status (as originally written): local, uncommitted, awaiting review — not part of commit
`143d52c` or any earlier commit.** *(Updated, Pass 3.1: this pass and Pass 3.1 together were
subsequently reviewed and published in the Phase 10J research-closeout commit — see §27.)*
Performed as the dedicated PATO re-verification pass explicitly deferred at the end of Pass 2.2.
Scope: SUP-001 through SUP-009 only (the nine existing PATO-sourced leads); no new supplier
discovery, no restaurant/accommodation/competitor work, no supplier contact, no code or deployment
changes. Full narrative detail is also recorded in
`docs/research/PHASE_10J/PASS_2_CHANGELOG.md`'s "Pass 3" section.

This pass separates four independent dimensions for every supplier — business identity, PATO
membership/listing, government licence validity, and Explore-Pakistan supplier/partnership status —
and never conflates them. In particular: **a current PATO listing, a PATO-displayed DTS licence
number, a live-looking website, or a linked social-media handle is not evidence of a valid
government licence or of any partnership with Explore Pakistan.** No such partnership exists for
any of these nine businesses; none was contacted.

### 26.1 Individual verification matrix

| Supplier ID | Business | PATO listing | PATO registration | DTS licence (as stated by PATO) | Government verification | Official website — inspected URL & outcome | Identity confidence | Contact status | Relationship status | Outstanding issue |
|---|---|---|---|---|---|---|---|---|---|---|
| SUP-001 | Active Tours Pakistan | currently_listed_on_pato | 54 | ID-1215 | government_source_inaccessible (SRC-003 522 timeout; SRC-015 empty result) | `activetourspakistan.com` (SRC-023) — live, matches name/licence/contact | strongly_corroborated | cross-matched (licence no., email, mobile/WhatsApp all match PATO exactly) | no agreement; research lead only | none material — identity strong, licence validity simply not independently checkable |
| SUP-002 | Adventure Baltistan Treks and Tours | currently_listed_on_pato | 265 | ID-2489 | government_source_inaccessible | `adventurebaltistantours.com` (SRC-029) — **domain does not resolve (DNS failure)** | single_source_only | not checked beyond PATO (website dead) | no agreement; research lead only | PATO-listed website domain is dead; no independent corroboration found this pass |
| SUP-003 | Adventure Center Pakistan Pvt Ltd | currently_listed_on_pato | 180 | ID-2231 | government_source_inaccessible | **PASS 3.1:** `adventurecenter.com.pk` (SRC-032) — live, matches name/address/phone/licence number exactly (no discrepancy) | strongly_corroborated (upgraded, Pass 3.1) | cross-matched (address, phone, licence no. 2231) | no agreement; research lead only | none material — identity and licence identifier both now corroborated by a genuine official website |
| SUP-004 | Adventure Hunza Tours, Trekking And Expeditions | currently_listed_on_pato | 76 | ID-964 | government_source_inaccessible | `adventurehunza.com` (SRC-024) — live, matches name | strongly_corroborated | cross-matched (address, phone, email) | no agreement; research lead only | none material |
| SUP-005 | Adventure Karakoram Pakistan | currently_listed_on_pato | 261 | ID-3540 (PATO) vs **ID-2540** (company site, Asaan Safar) — **licence_identifier_discrepancy** | government_source_inaccessible / not-independently-verified | `adventurekarakoram.com` (SRC-025, SRC-033) — live, matches name/address/phone/email exactly | strongly_corroborated (identity only — see licence caveat) | cross-matched on identity (address, phone, email, three independent sources agree) | no agreement; research lead only | **PASS 3.1: unresolved licence-number discrepancy** between PATO (ID-3540) and two independent non-government sources (company site + Asaan Safar, both ID-2540) — neither number asserted current/valid; see §26.10 |
| SUP-006 | Adventure Tours Pakistan | currently_listed_on_pato | 001 (lowest observed — long-established member) | ID-210 | government_source_inaccessible | `atp.com.pk` (SRC-030) — **inaccessible** (403 over HTTP, SSL error over HTTPS); **website field corrected**: PATO shows `atp.com.pk` for SUP-006, not the previously-recorded `adventurertreks.pk` (SRC-031), which belongs to an unrelated Lahore business | single_source_only (own website unreachable) | named contact (Naiknam Karim, President) captured; not independently cross-matched beyond PATO | no agreement; research lead only | see §26.2 — resolved as `distinct_businesses_supported` vs. SUP-007, with a shared-address ambiguity still open |
| SUP-007 | Adventure Tours Pvt Ltd | currently_listed_on_pato | 69 | ID-1411 | government_source_inaccessible | none per PATO (`Website: –`); email domain `discoverpakistan.com` (SRC-028) is live but shows a differently-branded operation, not this business's name/address | ambiguous_identity | named contact (Ashraf Aman, Managing Director) captured; email-domain match only, single-source | no agreement; research lead only | see §26.2 — same shared-address ambiguity with SUP-006 |
| SUP-008 | Adventure Trips Advisor | currently_listed_on_pato | 137 | ID-2137 | government_source_inaccessible | `atap.com.pk` (SRC-026) — live, title names the business — **corrects Pass 1/2's "no website found"** | strongly_corroborated | cross-matched (name, address area) | no agreement; research lead only | none material |
| SUP-009 | Alpine Adventure Guides | currently_listed_on_pato | 83 | ID-1608 | government_source_inaccessible | `adventureguide.com.pk` (SRC-027) — live; **resolves the Pass 1/2 domain-mismatch flag**: the previously-recorded `alhayat.com.pk` (unrelated Lahore business) was a misattribution | strongly_corroborated — `official_website_relationship_confirmed` | cross-matched exactly (phone, email, licence number) | no agreement; research lead only | resolved — see §26.4 |

### 26.2 SUP-006 / SUP-007 identity investigation

Both remain currently listed on PATO with distinct DTS licence numbers (ID-210 vs ID-1411),
distinct PATO registration numbers (001 vs 69), distinct named principals (Naiknam Karim, President
vs Ashraf Aman, Managing Director), distinct phone/WhatsApp numbers, and distinct email domains
(`atp.com.pk` vs `discoverpakistan.com`) — but an essentially identical street-level address
(Hameed Gar Road, Kashu Bagh, near PTDC Motel, Skardu; SUP-006 additionally names "ATP House" at
that address). SUP-006's own website (`atp.com.pk`) could not be opened (403/SSL error, SRC-030).
SUP-007's PATO-listed email domain (`discoverpakistan.com`, SRC-028) resolves to a live but
differently-branded site ("Discover Pakistan Holidays", US-format contact numbers only) that does
not display SUP-007's name, contact, or Skardu address on the pages inspected.

A significant Pass 1/2 data error was also found and corrected here: SUP-006's previously-recorded
website, `www.adventurertreks.pk`, actually belongs to a wholly unrelated PATO member — "Adventurer
Treks and Tours," a Lahore-based business (DTS Licence LHR-9428, Contact Omar Javaid) listed
immediately before SUP-006 in PATO's alphabetical directory — confirmed directly from PATO's own
page text (SRC-011). Likewise, SUP-007's previously-recorded website, `www.atp.com.pk`, is actually
SUP-006's own PATO-listed website, not SUP-007's (PATO shows SUP-007 has no website field at all).

**Conclusion: `distinct_businesses_supported`.** Different principals, different licence/PATO
registration numbers, different phone numbers and different email domains outweigh the shared
street address. The shared address is recorded as an open, unresolved ambiguity (most plausibly a
shared office building or compound common among Skardu's small tourism-office cluster) — **not**
evidence that these are the same legal entity, and not resolved further without contacting either
business, which was out of scope. Both supplier IDs are preserved unmerged, per the brief's explicit
instruction.

### 26.3 Government licence verification limitations

- `https://www.dtsgb.gog.pk/` (SRC-003) and `/directory/hotels`: retried directly; both still
  return HTTP 522 (Cloudflare connection timeout), identical to Pass 1/2's outcome. Still genuinely
  unavailable as of 2026-12-13, not a permanent conclusion.
- `https://e-tourism.visitgilgitbaltistan.gov.pk/plan-trip/operators` (SRC-015): retried directly;
  still loads successfully and still returns "No registered operators found matching search
  parameters" — the same real, empty result as Pass 2, not an error.
- **Result: for all nine suppliers, current government licence validity remains
  `government_source_inaccessible`.** No licence was confirmed current, no licence was confirmed
  expired, and no licence-register absence was treated as proof of being unlicensed. The only
  licence numbers on record for any of these nine businesses are PATO's own self-reported DTS
  Licence numbers (`pato_stated_number_only`), reconfirmed unchanged from Pass 1/2 for all nine.

### 26.4 SUP-009 domain mismatch — resolved

Opening `adventureguide.com.pk` (SRC-027) directly resolved this cleanly: page title "Home - Alpine
Adventure Guides Pakistan"; phone `+92 333 988 1713` (matches PATO's `03339881713` exactly); email
`climb@adventureguide.com.pk` (matches PATO exactly); "Licence: 1608" displayed directly on the page
(matches PATO's DTS Licence No. ID-1608); linked Facebook (`facebook.com/AAG.Pakistan`) and
Instagram (`aag.pakistan`) handles. The Pass 1/2 record's website, `alhayat.com.pk`, was a
misattribution of a different, unrelated PATO member's site ("Al Hayat Travels & Tours," Lahore) —
confirmed from PATO's own directory text (SRC-011), which lists that business immediately before
Alpine Adventure Guides. **Outcome: `official_website_relationship_confirmed`.** The original
"name/domain mismatch" flag is fully resolved as a Pass 1/2 research error, not a genuine business
inconsistency.

### 26.5 Newly discovered official sources

Nine new source-register entries were added this pass: `SRC-023` through `SRC-027` (the five
genuinely-matching official business websites, for SUP-001, SUP-004, SUP-005, SUP-008, SUP-009),
`SRC-028` (SUP-007's email-domain lead, ambiguous), and `SRC-029`–`SRC-031` (the three negative/
corrective findings: SUP-002's dead PATO-listed domain, SUP-006's inaccessible PATO-listed domain,
and the unrelated Lahore business formerly misattributed to SUP-006). `SRC-003`, `SRC-011`, and
`SRC-015` (all pre-existing) were reused and their inspection dates/notes updated, per the brief's
instruction never to duplicate an existing source ID.

### 26.6 Website and social-profile changes

Besides the SUP-006/SUP-007/SUP-009 corrections above: SUP-005's official website and full PATO
contact fields, previously recorded as "not-disclosed" due to an incomplete Pass 1/2 extraction, are
in fact fully displayed on PATO's own page and have been captured this pass. SUP-008's website was
previously recorded as not found; it is in fact live and name-matching (`atap.com.pk`). No
supplier's business name, licence number, or PATO registration number changed between Pass 1/2 and
Pass 3 — all nine remain currently listed with the same core identity as before. Social-media
handles were identified for SUP-001 (Facebook, linked from its own site) and SUP-009 (Facebook and
Instagram, linked from its own site) but, consistent with the brief's restriction, none of these
profile pages were independently opened or verified this pass — they are recorded as
`not-independently-verified-profile` links, not confirmed business profiles.

### 26.7 Overall evidence quality

Five of nine suppliers (SUP-001, SUP-004, SUP-005, SUP-008, SUP-009) now have `strongly_corroborated`
identity: currently PATO-listed, plus a live, name-matching official website with cross-matching
contact details. Three (SUP-002, SUP-003, SUP-007) remain `single_source_only` or
`ambiguous_identity` — PATO listing alone, a dead domain, no public channel, or an unresolved
email-domain-only lead, respectively. One (SUP-006) has a named PATO contact but an unreachable own
website. **Government licence validity could not be independently verified for any of the nine**,
because both public official sources (DTS-GB and the GB e-tourism portal's operator directory)
remain inaccessible or empty, exactly as in Pass 1/2 — this is an access limitation of this
research, not a finding about any business's compliance status.

### 26.8 Summary counts (computed from the updated CSVs)

- PATO records re-inspected: **9** (SUP-001 through SUP-009, all currently listed).
- Suppliers still listed on PATO: **9 of 9**.
- Supplier identities strongly corroborated (PATO + a cross-matching official website):
  **6** (SUP-001, SUP-003, SUP-004, SUP-005, SUP-008, SUP-009 — SUP-003 added in Pass 3.1).
- Supplier websites successfully inspected and loaded live: **7** (SUP-001, SUP-003, SUP-004,
  SUP-005, SUP-008, SUP-009's corrected domain, and SUP-007's email-domain lead
  `discoverpakistan.com`, counted separately as ambiguous).
- Supplier websites found inaccessible or dead on direct inspection: **2** (SUP-002's dead domain;
  SUP-006's unreachable domain).
- Supplier with no website field shown by PATO at all: **0** (SUP-003's was resolved in Pass 3.1
  via an independently-discovered website; PATO's own page still shows no website field for it).
- Public contacts cross-matched between PATO and an independent source: **7** (SUP-001, SUP-003,
  SUP-004, SUP-005, SUP-006 [PATO fields only, own site unreachable], SUP-008, SUP-009).
- DTS licence numbers found stated in PATO's current records: **9 of 9** (all as-stated, none
  independently re-verified).
- Licences independently verified as currently valid: **0**.
- Licences found expired: **0**.
- Licences for which current validity is not independently verifiable:
  **9 of 9** (`government_source_inaccessible`).
- Licence-identifier discrepancies found: **1** (SUP-005 — see §26.10).
- SUP-006/SUP-007 relationship outcome: **`distinct_businesses_supported`**, with an unresolved
  shared-address ambiguity (§26.2).
- SUP-009 website relationship outcome: **`official_website_relationship_confirmed`** (§26.4).
- Suppliers with no reliable independent evidence beyond the PATO listing itself: **2**
  (SUP-002, SUP-007 — SUP-003 resolved in Pass 3.1).

A missing or inaccessible government record was never counted as proof of an expired or invalid
licence for any of these nine businesses.

### 26.9 What remains unresolved after Pass 3 / Pass 3.1

- Current government licence validity for all nine suppliers — the two public official sources
  checked (DTS-GB, GB e-tourism operator directory) remain inaccessible/empty; no other publicly
  accessible official GB tourism-licence verification service was found or linked from either site.
- SUP-005's licence-identifier discrepancy (ID-3540 per PATO vs ID-2540 per the company's own site
  and Asaan Safar) — see §26.10. Not resolved; neither number asserted current or invalid.
- SUP-006/SUP-007's shared street address — plausible but unconfirmed (e.g. a shared office
  building); not resolvable without contacting either business, which is out of scope.
- SUP-007's relationship to `discoverpakistan.com` — single-source (email domain only); the site
  itself does not display SUP-007's name or Skardu address.
- SUP-002's identity rests on the PATO listing alone; its PATO-listed website domain does not
  resolve, and no independent corroborating source exists publicly, as far as this research found.
- SUP-006's own website remains unreachable; its identity corroboration is accordingly weaker than
  most of the other eight suppliers'.
- Recommended next research actions (not started in this pass): periodically retry the two
  government licence sources, since both failures are access-layer issues rather than confirmed
  permanent unavailability; if a different, independently-identifiable official GB
  tourism-licence-verification channel is ever found, use it instead of relying solely on
  DTS-GB/e-tourism; the SUP-005 licence-identifier discrepancy could be resolved by a future pass
  that directly contacts the business or the GB government, both explicitly out of scope here.

### 26.10 Pass 3.1 — SUP-005 licence-identifier discrepancy and SUP-003 website

Performed as a small follow-on correction after an independent review of the Pass 3 findings
flagged two items needing direct re-inspection, rather than a new research campaign. Date:
2026-12-13.

**SUP-005 (Adventure Karakoram Pakistan).** PATO's live directory entry was reopened directly and
still states `DTS Licence NO: ID-3540` (unchanged since Pass 1/2/3). The business's own official
website, `adventurekarakoram.com`, was reopened and its homepage inspected directly: it displays
`Govt License ID: 2540` — a different number — alongside a phone number (`+92 346 8485666`) that
exactly matches PATO's listed mobile (`0346-8485666`), confirming this is the same business, not a
different one. A secondary directory, Asaan Safar (`asaansafar.pk`), which states its listings come
"from the register of Pakistan's Department of Tourist Services (DTS)," was checked and has a live
entry for this exact business — address `Satellite Town, Ali Abad, Skardu`, email
`info@adventurekarakoram.com`, and phone `+923555115666`, all matching PATO's record exactly — and
states licence number `ID-2540`, agreeing with the company's own website, not with PATO.

This is recorded as a **`licence_identifier_discrepancy`**: PATO's self-reported number (ID-3540)
is preserved in its own evidentiary context; the company-website/Asaan-Safar number (ID-2540) is
recorded separately as agreed upon by two independent non-government sources. **Neither number is
asserted as the correct or currently valid government licence** — Asaan Safar is a private
directory/marketplace, not a government body, and its claim to source from the DTS register was not
independently verified against the government register itself (which remains inaccessible). The
government licence's current validity for SUP-005 remains **not-independently-verified**. The
business or any government department was not contacted to resolve this, per the research brief's
restriction.

**SUP-003 (Adventure Center Pakistan Pvt Ltd).** A separate, independently-discovered website,
`https://adventurecenter.com.pk/`, was reopened and inspected directly (Home, About, Contact Us,
footer). It identifies the business as "Adventure Center Pakistan (PVT. Ltd)," located at "Office No
07 Super Market, Jutial, Gilgit" (matching PATO's Jutial, Gilgit, office-07 address), with phone
`+92-5811458809` (matching PATO's PTCL `0092-5811-458809` exactly) and a footer line reading
"License ID: 2231" — matching PATO's DTS Licence No. ID-2231 exactly, with **no discrepancy**
(unlike SUP-005). No inconsistent or placeholder telephone text was found on the pages inspected.
This website is now registered as `SRC-032` and referenced from SUP-003's record; SUP-003's identity
confidence is upgraded to `strongly_corroborated`. PATO's own directory page still shows no website
field for this business — that remains correctly recorded as a PATO-page limitation, not a product
of this website's existence.

**Government sources — one final bounded check.** `https://www.dtsgb.gog.pk/` was checked once more
and still returns HTTP 522; the GB e-tourism portal's `/plan-trip/operators` directory was checked
once more and still returns a real, empty result set ("No registered operators found matching search
parameters"). Neither was retried further, per the brief's explicit bounded-check instruction.
**Government licence verification is closed as a known, honestly-recorded research limitation**,
not as evidence that any of the nine suppliers is licensed or unlicensed.

New source-register entries: `SRC-032` (Adventure Center Pakistan's website), `SRC-033` (Adventure
Karakoram's own licence claim), `SRC-034` (Asaan Safar's corroborating-but-non-government entry).
Source-register total after Pass 3.1: **34** (was 31 after Pass 3).

## 27. Phase 10J — Final Research Closeout

**This section is the authoritative closing statement of the Phase 10J research phase**, covering
Pass 1 through Pass 3.1.

**PATO verification.** All nine existing PATO-sourced supplier leads (SUP-001–SUP-009) were
re-inspected directly against PATO's live Members Directory A-Z page in Pass 3, and the two
follow-on items were re-checked in Pass 3.1. All nine remain `currently_listed_on_pato`, with the
same business name, DTS licence number, and PATO registration number as in Pass 1/2.

**Website verification outcomes.** Six of nine suppliers (SUP-001, SUP-003, SUP-004, SUP-005,
SUP-008, SUP-009) now have a live, name-matching official website independently cross-matching
PATO's contact details — `strongly_corroborated` identity. Two (SUP-002, SUP-006) have
PATO-listed/claimed websites that are respectively dead (DNS failure) and unreachable (403/SSL
error). One (SUP-007) has no PATO-listed website; its email domain resolves to a live but
differently-branded, single-source-only lead.

**SUP-005 licence discrepancy.** A genuine, unresolved `licence_identifier_discrepancy` exists
between PATO (ID-3540) and two independent non-government sources that agree with each other
(ID-2540) — recorded in full in §26.10, with both numbers preserved in their own evidentiary
context. Current licence validity for SUP-005 remains not-independently-verified under either
number.

**SUP-003 website.** `adventurecenter.com.pk` was newly verified in Pass 3.1 (`SRC-032`),
independently cross-matching name, address, phone, and DTS licence number — no discrepancy.

**SUP-006/SUP-007 distinction.** Maintained as `distinct_businesses_supported` — different
principals, PATO registration numbers, DTS licence numbers, phone numbers, and email domains. The
shared street address remains an open, unresolved ambiguity; neither record was merged or deleted,
and no ownership relationship between them is claimed.

**SUP-009 correct website.** `adventureguide.com.pk` is the current, PATO-matching official website
(`official_website_relationship_confirmed`); the old `alhayat.com.pk`, preserved only in historical
notes, belongs to an unrelated Lahore business and is not presented as SUP-009's current website.

**Government verification limitations.** Both public official sources checked throughout this
research — the GB Directorate of Tourist Services (`dtsgb.gog.pk`, HTTP 522 every time it was
checked across Pass 1 through Pass 3.1) and the GB e-tourism portal's operator directory (loads, but
returns a real, empty result every time it was checked) — remain unusable for independently
confirming any of the nine suppliers' current government licence status. This is recorded as a
**known research limitation**, not as evidence that any supplier is unlicensed, and is now formally
closed rather than retried further.

**Final counts.** Source-register records: **34**. Supplier leads: **11** (SUP-001–SUP-011,
unchanged and stable throughout). Restaurant records: 4 real + 1 NOTE. Accommodation-rate records:
6. Competitor matrix rows: 9. Tour quotations: 0 actual + 1 NOTE. Destination-coverage operator
counts: Hunza/Karimabad 1, Skardu 6, Gilgit (city) 2 — unchanged, since no supplier's primary
recorded locality changed in Pass 3 or Pass 3.1.

**All outstanding uncertainty**, honestly carried forward and not resolved by assumption: current
government licence validity for all nine GB suppliers; SUP-005's licence-identifier discrepancy;
SUP-006/SUP-007's shared-address relationship; SUP-007's single-source identity; SUP-002's
dead-website, single-source identity; the ten named GB e-tourism lead properties from the original
Phase 10J brief; whether TripMarshals itself collects payment past its sign-in wall; tour-quotation
capture; restaurant research outside GB; and most `destination_coverage.csv` rows outside
Hunza/Skardu/Gilgit.

### Research completion decision

**Phase 10J research is complete enough to support Phase 11A's marketplace data-foundation
implementation.**

This does **not** mean all suppliers are verified, licensed, contracted, or ready for public
listing. It means:

- The initial supplier evidence has been collected, for all eleven supplier leads.
- The remaining uncertainty has been classified honestly and explicitly, field by field, rather than
  left ambiguous or silently resolved.
- The application can now implement verification and provenance workflows (SourceEvidence,
  independent status fields) designed around exactly this kind of partial, honestly-classified
  evidence — rather than waiting for evidence that may never become available through public
  research alone.
- New research can continue incrementally, as part of ordinary marketplace content operations (e.g.
  periodically retrying the government sources, or investigating a supplier once real contact
  becomes appropriate), rather than blocking all engineering work indefinitely.

Unverifiable government licensing information remains **explicitly unresolved** rather than a
blocker: Phase 11A's data model is designed specifically to represent "unknown" and "not
independently verified" as real, legitimate, non-blocking states — not to pretend otherwise.

This research phase stops here, after Pass 3 and Pass 3.1, pending commit. No marketplace feature,
model, API, booking flow, or visual theme was implemented as part of this research; no PATO
operator, government department, or supplier was contacted at any point across any pass.
