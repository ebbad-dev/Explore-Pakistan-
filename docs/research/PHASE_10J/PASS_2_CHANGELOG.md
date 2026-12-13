# Phase 10J — Pass 2 Changelog

Supplier Research Expansion, Data Validation & Market Verification. Research-only.

**Publication status (updated — see the "Pass 2.2" section below for the current, accurate
historical sequence):** Pass 2 itself stopped with all work as local, uncommitted file changes, per
its own stop condition at the time this changelog was first written. The user subsequently reviewed
and published the eight intended Pass 2 research files in commit
`ad13412ed6b1c0da60fb547dc388bbd1bea5f91e` on `origin/main`. Pass 2.1's corrections were made
**after** that publication and were themselves subsequently reviewed and published separately in
commit `2fa18040b3ab76ede82340a398570e16d88cbfad`. Pass 2.2's corrections (recorded in the section
below) were made after that, as a further, separate, subsequent change — none of these later
corrections are part of, or should be read as having been included in, either earlier commit.

Date of research: 2026-12-12. Baseline: `origin/main` at commit `df85a218b8cef9926bf74c65a9f6bc38809e8614` (unchanged by Pass 2 itself).

## 1. CSV syntax corrections (§4)

All seven CSV files were parsed with Python's `csv` module and every row's field count compared against its header. Mismatches found and fixed — all caused by an unquoted field containing a comma, or a missing field silently shifting every later column:

| File | Row(s) | Problem | Fix |
|---|---|---|---|
| `accommodation_rates.csv` | ACC-005 | Missing `checkin_checkout_or_season` field (17 fields vs. header's 18) | Inserted `not-disclosed` placeholder |
| `supplier_leads.csv` | SUP-004, SUP-007 | Unquoted trailing fields containing commas | Wrapped in quotes |
| `supplier_leads.csv` | SUP-010 | Missing `licence_status` field (16 vs. 17) | Inserted `not-applicable` placeholder |
| `source_register.csv` | SRC-013 | Unquoted `source_owner` field containing a comma | Wrapped in quotes |
| `competitor_matrix.csv` | 4 rows | Unquoted `feature`/`evidence_and_notes` fields containing commas | Wrapped in quotes |

After these fixes, a full re-parse confirmed **zero header/row field-count mismatches across all seven files**. Fresh Pass 2 additions (below) were themselves re-validated with the same parser after every edit; several newly-introduced mismatches from quick appends were caught and corrected the same way before this changelog was written. Final state: 0 mismatches, 0 duplicate identifiers, 0 orphaned `accommodation_rates.csv → supplier_leads.csv` references, across all seven files.

## 2. Factual corrections (§4, named inconsistencies)

- **"Six CSV files" → "seven CSV files"**: `docs/PHASE_10J_RESEARCH.md` line 8 incorrectly said six; corrected to seven (all seven existed since Pass 1).
- **Skardu operator count**: `destination_coverage.csv`'s Skardu row said `tour_operators_found = 5` while its own notes field listed and named six operator IDs and literally flagged itself as "miscounted." Corrected the count to `6` and rewrote the note to state the correction explicitly.
- **Supplier_leads.csv duplicate-business flag (SUP-006/SUP-007)**: investigated no further this pass beyond the existing flag — no new evidence was found either confirming or refuting a relationship; the flag is preserved as an open question, not resolved by assumption.
- **SUP-009 website/name mismatch**: not independently re-investigated this pass; remains an open flag from Pass 1.

## 3. GB e-tourism portal investigation (§5) — new source, verified official, two non-functional directories

`https://e-tourism.visitgilgitbaltistan.gov.pk/` was investigated and its official authority **confirmed** through independent corroboration (not assumed from the domain name):
- Real GB Secretariat physical address and phone number in its footer.
- "Designed & Developed by IT Department GB," linking to the separately-real `gbit.gov.pk` domain.
- Its own "Useful Links" page cross-links to `www.dtsgb.gog.pk`, GB's already-known (separately verified) licensing directory — a same-government cross-reference.

However, its two directory features were found **non-functional**, not merely slow or bot-blocked:
- `/plan-trip/hotels-and-resorts` returned "Service Unavailable — unable to fetch data from the external service" on three separate checks.
- `/plan-trip/operators` loaded a real, correctly-structured table but returned zero rows ("No registered operators found").

**Consequence**: none of the ten property names named in the Pass 2 brief (BROQ Resort, Byarsa Hotel Skardu, Snowland Resort Skardu, Diwan-e-Hunza Resort, Hunza Embassy Hotels & Resorts, Gulmit Tourist Inn, Eagle's Nest Hotel, PC Legacy Hunza, The Hermes Hotel and Backpackers Hostel, Concordia Motel Skardu) could be verified through this source this pass, because the source itself currently returns no data. This is reported honestly as a source-availability gap, not filled in by assumption or by treating the brief's own list as pre-verified. `hotelsofgilgitbaltistan.com`, linked from the same Useful Links page, was separately attempted and found blocked by a Cloudflare bot-check (HTTP 403) — not bypassed.

New source-register entries added: SRC-015 (e-tourism portal), SRC-016 (hotelsofgilgitbaltistan.com).

## 4. GB accommodation research expansion (§6) — one new restaurant, no new properties from the ten named leads

The ten named lead properties in §5/§6 were **not independently located or verified this pass** — the one official directory meant to cover them was non-functional (see §3 above), and no alternative verification of those ten specific names was attempted within this pass's time budget. This is recorded as unfinished work, not as ten negative findings.

One new, real, well-corroborated business was found and added: **Cafe De Hunza** (Karimabad, est. 1998, still family-run — see §6 below for details). No other new accommodation properties were added.

## 5. Hunza Serena Inn rate-evidence re-verification (§7) — identity greatly strengthened, rate still unresolved

- Apricot Tours' page re-verified live: rate table matches Pass 1 exactly. New nuance: the page explicitly calls Hunza Serena Inn a "partner hotel," which is a reseller/partnership self-description, not a claim of hotel-authorized rate publication — the `operator_package_allocation` classification is correctly preserved, not upgraded.
- A minor, unresolved discrepancy on Apricot's own page (a "$140" teaser figure vs. the $150 table figure) is preserved rather than resolved by picking one.
- **New**: Serena Hotels' actual official Hunza property page was located at `https://www.serenahotels.com/hunza` (a guessed Pass-1 path, `/hunzaserena`, had been wrong). This page yielded real property-level contact details (phone, email, address, official Instagram) and a real official Amadeus/TravelClick reservation engine link. The reservation engine's date-selection step was reached but deliberately not completed — proceeding further was judged to cross from page-viewing into using a reservation engine, which this research phase treats cautiously.
- **Result**: ACC-006 remains `price_not_found` — the property's own official rate is still not captured — but the surrounding evidence (identity, contact, booking path) is now substantially stronger. SUP-010 updated accordingly.

New source-register entries: SRC-017 (Apricot re-verification), SRC-018 (Serena official page + reservation engine), SRC-020 (official Instagram profile).

## 6. PATO/supplier research expansion (§8) — not substantively advanced this pass

SUP-001 through SUP-009 were **not individually reopened or re-verified** this pass beyond what Pass 1 already recorded; the SUP-006/SUP-007 and SUP-009 flags remain open, un-investigated further. This is explicitly recorded as unfinished work for a future pass, not represented as completed.

## 7. Instagram/social-profile research (§9) — one real lead found; access limitations documented

- `site:instagram.com` search-engine queries (tried for several Hunza/Skardu tour-package and guest-house phrases) returned **zero** Instagram results in this research environment — not a block, the search tool simply does not appear to surface instagram.com pages for these queries.
- Direct navigation worked for: a known profile URL (`@hunzaserenahotel`, found via the hotel's own site footer — confirmed real, 4,402 followers, content matching the real business) and one hashtag explore page (`#HunzaValley`), whose top post yielded one new, real, well-corroborated business lead: **Trip Tasia Travels** (SUP-011), a general Islamabad-based travel agency that markets Northern Pakistan tours — phone/email/address cross-matched between the Instagram post and its own live website.
- A second hashtag page (`#SkarduTour`) immediately redirected to Instagram's login wall on the very next navigation. Per the brief's restriction on bypassing login walls or retrying aggressively, Instagram research was stopped here rather than pushed further.

**Honest summary**: one hashtag-page lead, one direct-link profile confirmation. This is a small, bounded result — consistent with the brief's own preference for "a small set of credible public business profiles, not hundreds of unverified handles" — not an exhaustive social-media sweep.

## 8. Restaurant/menu research (§10) — first restaurant records in either pass

Pass 1 performed zero restaurant research. Pass 2 added:
- **Cafe De Hunza** (Karimabad, Hunza) — a real, live, well-documented business (est. 1998 by Shafqat Ali, now run by his sons; real address, phone, hours, 4.4★/1,750+ Google reviews). Its official website publishes three real PKR **shop-product** prices (Hunza Walnut Cake ₨5,700; Walnut Oil ₨900–1,600; Salajit ₨2,000–4,200) and a real dine-in **menu item list** (omelettes, coffees, teas, sandwiches, etc.) — but the dine-in menu explicitly has **no published prices** ("Selection may vary. Please ask our team about today's available items."). This distinction is preserved exactly: shop prices are recorded as real current prices; no price is attributed to any dine-in item.
- An attempt to verify Skardu-area restaurants via Foodpanda found one real caution: "Dhaba de Baltistan" (a Baltistan-themed name found via search) turned out, on direct inspection, to be located in **Rawalpindi**, not Skardu — a mislocation that would have been missed without opening the actual page. Two further Foodpanda pages returned HTTP 403 and were not retried, per the brief's restriction on aggressive automated access.
- No restaurant research was attempted for any area outside Gilgit-Baltistan this pass.

## 9. Tour quotations (§11) — not advanced this pass

No new operator-specific package quotations were captured; `tour_quotations.csv` remains header-only plus its explanatory NOTE row. This is recorded as unfinished work.

## 10. Competitor research expansion (§12)

Three additional Pakistani platforms were directly visited and verified live (none had been checked in Pass 1):
- **sastaticket.pk** — confirmed a general OTA (flights/buses/Umrah/visas/packages), not a curated tours marketplace; explicitly advertises iOS/Android apps.
- **tripmarshals.com** — a genuinely close structural competitor: an explicit multi-operator trip-comparison marketplace ("Verified operators, compared") with real, named-operator, currency-labeled prices shown directly on its own homepage (e.g., Chogori Adventure's K2 Base Camp trek at USD 2,300), a trip-cost estimator, and a visible supplier-onboarding call-to-action ("You run trips? List your company"). This is the closest same-market structural precedent for Explore Pakistan's intended marketplace model found in either pass.
- **bookin.pk** — a hotel-only OTA/aggregator; its homepage directly displays per-city property counts (Islamabad 1,074; Skardu 39), giving a useful, directly-comparable public benchmark against this project's own near-zero verified Gilgit-Baltistan accommodation coverage.

`competitor_matrix.csv` rows were updated with these real findings (replacing several Pass-1 placeholders of "unverified-this-pass") and one new row was added for supplier-onboarding, plus one row documenting Booking.com Demand API's official prerequisites (gated behind becoming a registered Managed Affiliate Partner with a signed contract — public API documentation does **not** itself grant usable access). International benchmarks (Airbnb, Agoda, Expedia, GetYourGuide, TripAdvisor) and the remaining Pakistani platform (none further named) were **not** independently re-verified this pass; existing "well known, not re-verified" notes are preserved rather than invented into false verifications.

## 11. Destination coverage recomputation (§16)

- Skardu's operator count corrected from 5 to 6 (see §2 above).
- Hunza/Karimabad row updated to reflect: real property-level contact now confirmed for Hunza Serena Inn; a real official booking *path* (not a rate) now confirmed; one new restaurant added (with the price-vs-no-price distinction preserved); the new GB e-tourism source added to `usable_official_sources` (noted as currently non-functional for directories).
- Other rows (Lahore, Murree cluster, KP/AJK/Sindh/Balochistan rows) were **not** re-verified against new Pass 2 data this pass — they remain as Pass 1 left them.

## 12. Records added this pass

- **Supplier leads**: SUP-011 (Trip Tasia Travels) — 1 new record. Total: 11 (was 10).
- **Source register**: SRC-015 through SRC-020 — 6 new records. Total: 20 (was 14).
- **Restaurant menus**: 4 new real rows (RST-001-1 through RST-001-4, one distinct business, Cafe De Hunza). Total real rows: 4 (was 0).
- **Competitor matrix**: 1 new feature row (supplier onboarding) + 1 new row (booking-API research); 7 existing rows updated with new evidence. Total rows: 9 (was 7).
- **Accommodation rates**: 0 new rows; ACC-006 updated with stronger context, still `price_not_found`.
- **Destination coverage**: 0 new rows; 2 existing rows corrected/updated (Hunza, Skardu).

## 13. What remains unfinished (honestly reported, not fabricated)

- The ten named GB e-tourism lead properties: not independently verified (source was non-functional).
- SUP-001 through SUP-009: not individually reopened/re-verified this pass.
- SUP-006/SUP-007 duplicate flag and SUP-009 name/website mismatch: still open, not resolved.
- Tour-quotation capture from named operators (§11): not started.
- Restaurant research outside Gilgit-Baltistan: not started.
- International competitor benchmarks beyond the Booking.com API prerequisites check: not independently re-verified this pass.
- PDF search (§14): not re-performed this pass — see the main report's updated §14 section for an explicit restatement of this gap.
- Full four-dimension verification-status policy (§15): not formally retrofitted onto every existing row this pass; applied in spirit (e.g., keeping SUP-011 at "research lead," never elevating to "authorized_partner") but not mechanically added as new columns.
- Destination coverage rows other than Hunza/Skardu: not re-verified against Pass 2 findings.

A small number of strong, independently-verified records was prioritized over inflating counts with unverified leads, per the brief's own stated preference.

---

# Pass 2.1 — Post-publication data and documentation corrections

Performed after an independent review of the published Pass 2 deliverables (commit `ad13412ed6b1c0da60fb547dc388bbd1bea5f91e`). This is a **corrective pass**, not a new research campaign: it fixes specific data-integrity and documentation issues identified in that review, using the same evidence-only standard as Pass 2. Date: 2026-12-12 (same day, later in the session). None of these corrections were part of, or already present in, commit `ad13412` — that commit's content is exactly what it was when pushed; these are new, subsequent edits.

## 1. Duplicate/stale NOTE row in `restaurant_menus.csv`

The file held two `NOTE` rows: a stale Pass 1 one stating "no restaurant research was completed... headers only," and an accurate Pass 2 one. The Pass 1 statement was no longer true after Pass 2 added four real Cafe De Hunza records. **Fix:** removed the stale row; kept and clarified the accurate one to explicitly separate (a) three real, currently-published PKR shop-product prices, (b) a real dine-in menu item list with no published prices, and (c) the fact that restaurant research outside Gilgit-Baltistan remains incomplete. The four `RST-001-1` through `RST-001-4` records and all their evidence, source URLs, prices, categories and publication-eligibility notes were preserved unchanged.

## 2. Trip Tasia Travels (SUP-011) location and identifier correction

**Problem:** `province` read "Punjab (head office; markets Northern Pakistan/GB tours)" while `district` read "Islamabad Capital Territory" — nesting a federal territory inside a province it is not part of. `destination_identifier` held an explanatory sentence, not a usable identifier.

**Fix:** `province` → `Islamabad Capital Territory`; `district` → `Islamabad`; `destination_identifier` → `islamabad` (an existing destination id already used in `src/data/destinations.js`, chosen because it matches the convention other supplier rows follow — their own base locality — rather than inventing a new slug). The full published street address was preserved unchanged. The record continues to state explicitly that Trip Tasia Travels is a general Islamabad-based travel agency that *markets* Northern Pakistan destinations, not a GB-based or GB-specialized operator.

## 3. Missing source-register entry for Trip Tasia's own website

`supplier_leads.csv` cited `www.triptasiatravels.com` as corroborating evidence for SUP-011, but no source-register entry existed for it. Re-opened and reconfirmed the site live (title "Trip Tasia Travels | Comfort you deserve"; phone/email/address matching the Instagram-sourced evidence). **Added `SRC-021`** (category `official_business_website`) and referenced it from `SUP-011.source_references` alongside the existing `SRC-019` (Instagram). All existing source IDs (SRC-001 through SRC-020) were retained unchanged.

## 4. Hunza Serena property's canonical name and alias

**Problem:** the review flagged a naming discrepancy — the official Serena property page uses a different name than the one `supplier_leads.csv`/`accommodation_rates.csv` use for all rate observations.

**Verification performed:** reopened `https://www.serenahotels.com/hunza` directly and inspected its `<title>`, `<h1>`, and booking widget: all three say **"Hunza Serena Hotel."** "Hunza Serena Inn" does not appear anywhere on the official page; it is the name used by Apricot Tours' page and several OTA listings (confirmed by re-checking the existing Apricot Tours source, SRC-017).

**Fix:**
- `SUP-010.canonical_business_name` corrected to state the official name is Hunza Serena Hotel, with "Hunza Serena Inn" explicitly documented as the Apricot Tours/OTA alias — not a separate property. `SUP-010`'s supplier ID is unchanged.
- `accommodation_rates.csv` ACC-001 through ACC-005 (all Apricot Tours/OTA-sourced observations) **keep** "Hunza Serena Inn" in `property_name`, now annotated as the source's own alias name — preserving the source-specific name, per the brief's own instruction not to destroy it.
- `accommodation_rates.csv` ACC-006 (the row representing the property's own official rate — still `price_not_found`) updated to the corrected official name, "Hunza Serena Hotel."
- `destination_coverage.csv`'s Hunza/Karimabad note updated with the same clarification.
- No second property record was created. All rate IDs (`ACC-001`–`ACC-006`) and the supplier ID (`SUP-010`) are unchanged. The distinction between property identity evidence, property-level contact, official booking path, operator-published rate observations, third-party OTA rate observations, and the property's own official rate (still unobserved) is preserved exactly as before — only the name was corrected, not any evidentiary classification. The reservation engine was **not** re-used to fabricate a rate.

## 5. TripMarshals booking-model correction

**Problem:** Pass 2's `competitor_matrix.csv` described TripMarshals as a "compare and refer to the operator's own site" model.

**Verification performed:** reopened `tripmarshals.com`, confirmed "View trip" links stay on tripmarshals.com itself (not an external redirect to the operator), opened a specific trip page (Chogori Adventure's K2 Base Camp trek), and found a "Reserve N seat(s)" link hosted directly on tripmarshals.com (`/trips/.../bookings/new?...`). Following that link redirected to `/users/sign_in` — a sign-in wall. Per this research's restriction on creating accounts, the flow was **not** followed past sign-in.

**Fix:** corrected the `competitor_matrix.csv` row to state that TripMarshals runs an in-platform, account-gated booking-request flow (not a simple refer-elsewhere model), and that whether TripMarshals itself collects payment, merely forwards a request to the operator, or does something else, **remains unknown** — this is not assumed either way. The earlier "second same-market precedent for an enquiry/referral-based approach" claim was corrected to note TripMarshals' own model is only partially understood and should not be cited as confirming the same pattern as FindMyAdventure.pk.

## 6. Unsupported "established, successful norm" claim corrected

Pass 2 had written that visible upfront pricing (as seen on tripmarshals.com) was "strong evidence this upfront-pricing pattern is already an established, successful norm in this exact market segment." This overclaims: the research supports only that the pattern is *observed*, not that it is commercially *successful* or *market-wide adopted*, neither of which this research measured. **Fix:** corrected to: "Observed competitive pattern: relevant Pakistani travel platforms display upfront prices for at least some products."

## 7. Report and changelog publication-status corrections

Both `docs/PHASE_10J_RESEARCH.md` and this changelog previously stated, unconditionally, that nothing in this phase had been committed or pushed. That was accurate at Pass 2's own stop condition but became stale once the user reviewed and published the eight intended files as commit `ad13412ed6b1c0da60fb547dc388bbd1bea5f91e`. **Fix:** both documents now distinguish the original Pass 2 stop condition (local, uncommitted) from the subsequent publication (commit `ad13412`), and identify Pass 2.1 as a later, separate corrective change made on top of that published commit — not retroactively folded into it.

## 8. Unresolved issues (honestly reported, not resolved by assumption)

- Whether TripMarshals itself collects payment, or merely forwards a booking request to the operator, past its sign-in wall — not determined; the flow was not followed past sign-in per this research's account-creation restriction.
- SUP-006/SUP-007 possible-duplicate flag — not re-investigated this pass.
- SUP-009 website/name mismatch — not re-investigated this pass.
- The ten named GB e-tourism lead properties — remain unverified (the source directory itself was found non-functional in Pass 2).
- PATO operator re-verification (SUP-001 through SUP-009) — not performed this pass.
- Tour-quotation capture — not performed this pass.
- Restaurant research outside Gilgit-Baltistan — not performed this pass.
- Most `destination_coverage.csv` rows outside Hunza/Skardu — not re-verified against Pass 2/2.1 findings.

No additional file beyond the eight already in this phase's permitted scope was required to make any of the above corrections; nothing triggered a scope-expansion stop.

---

# Pass 2.2 — Final structured-data hygiene corrections

Performed after a second independent review of the published Pass 2.1 deliverables (commit `2fa18040b3ab76ede82340a398570e16d88cbfad`). This is a **small data-hygiene pass**, not a new supplier-research campaign — it does not start PATO re-verification and does not reopen SUP-001 through SUP-009. Date: 2026-12-13.

**Historical sequence, for the record:** Pass 2 originally stopped uncommitted → published as `ad13412ed6b1c0da60fb547dc388bbd1bea5f91e` → Pass 2.1 corrections published separately as `2fa18040b3ab76ede82340a398570e16d88cbfad` → Pass 2.2 (this section) is the next separate corrective change, made after that.

## 1. Clean canonical name for SUP-010

**Problem:** `canonical_business_name` contained explanatory prose ("Hunza Serena Hotel (PASS 2.1 CORRECTION: this is the official name, confirmed directly from...)") — an invalid structured-data value for a name field.

**Fix:** corrected to exactly `Hunza Serena Hotel`. The explanation (official name vs. the Apricot Tours/OTA alias "Hunza Serena Inn") was moved into `confidence_and_limitations`. Preserved facts: official name is Hunza Serena Hotel; "Hunza Serena Inn" is the alias used by Apricot Tours and some OTA listings; both refer to the same property; supplier ID remains `SUP-010`; no second property record created.

## 2. Clean source-specific property names in `accommodation_rates.csv`

**Fix:** ACC-001 through ACC-005 (Apricot Tours/OTA observations) now carry the clean source-specific name `Hunza Serena Inn` in `property_name` — the alias explanation was moved into `publication_eligibility`. ACC-006 (the property's own official rate, still `price_not_found`) carries the clean official name `Hunza Serena Hotel`, with its own alias note moved into its existing notes field. Nothing else about these six rows was altered: rate amounts, currency, occupancy, room types, rate basis, source URLs, rate classifications, availability statuses, confidence levels, and rate IDs are all unchanged. The core distinction is unchanged: ACC-001–004 are Apricot Tours' operator-published observations, ACC-005 is a third-party OTA observation, ACC-006 is the hotel's own official rate — not found. No observation was upgraded to an official rate.

## 3. SRC-020 added to SUP-010's source references

SUP-010 relied on the property's official Instagram profile, which already had its own source-register entry (`SRC-020`, added in Pass 2), but did not cite it. Added `SRC-020` to `SUP-010.source_references`, alongside the pre-existing SRC-014, SRC-017, and SRC-018 — all preserved unchanged. The supplier record continues to distinguish the official property website, the official property Instagram, the official reservation engine, operator-published rates, and OTA rate observations as separate evidence categories.

## 4. Trip Tasia's (SUP-011) social-profile field corrected

**Problem:** `public_social_profile` held `https://www.instagram.com/explore/tags/hunzavalley/` — an Instagram hashtag discovery page, not Trip Tasia's own business profile. The account handle `triptasiatravel` was observed authoring the top post on that hashtag page, but the actual profile page was never independently opened or verified.

**Fix:** `public_social_profile` corrected to `not-independently-verified-profile`. The discovered-but-unverified handle is preserved in `identity_evidence`, with an explicit statement that the hashtag discovery URL must not be treated as Trip Tasia's verified profile and that no direct profile URL was assumed to work. `SRC-019` (the actual discovery evidence — the hashtag page) and `SRC-021` (the business's own website) remain referenced in `source_references`, unchanged. Trip Tasia remains classified as an Islamabad-based general travel agency that markets Northern Pakistan destinations, not a GB-based operator. Location, district, destination identifier and contact information were left unchanged — no concrete inconsistency was found in them this pass.

## 5. Cafe De Hunza added to the source register

Cafe De Hunza appears in four real restaurant records (`RST-001-1` through `RST-001-4`, IDs and content unchanged) but its official website (`https://cafedehunza.com/`) had no dedicated source-register entry. Reopened and reconfirmed live (title "Cafe De Hunza – Café and Shop in Karimabad, Hunza"). Added `SRC-022` (`official_business_website`), describing: business identity and history; real address/phone/hours shown on the site; the three real, currently-published PKR shop-product prices; and the dine-in menu's explicit absence of published prices — without inferring that shop-product prices are restaurant meal prices, and without claiming the website establishes current dine-in availability. `restaurant_menus.csv`'s NOTE row was updated to reference `SRC-022`. No new restaurant identifier or business record was invented to accommodate this provenance addition.

## 6. Hunza/Skardu/Gilgit operator-count correction and methodology

**Problem:** `destination_coverage.csv`'s Hunza row reported `operators_found = 4` while its own notes field listed five supplier IDs (SUP-001, SUP-003, SUP-004, SUP-002, SUP-005) — an internal inconsistency, and the notes further contained confusing wording suggesting Skardu-addressed operators were somehow counted under the Hunza row.

**Fix — counting rule adopted and documented:** `operators_found` is defined as the number of unique supplier records whose **recorded primary business locality/address** belongs to that coverage row. A supplier is not counted merely because it serves, markets, or operates tours to a destination; each supplier is assigned to its primary recorded locality exactly once. Applying this rule to the actual supplier records (SUP-001 Gilgit; SUP-002 Skardu; SUP-003 Gilgit; SUP-004 Karimabad, Hunza; SUP-005 through SUP-009 Skardu):

| Row | Corrected `operators_found` | Supplier IDs |
|---|---|---|
| Hunza / Karimabad | **1** (was 4) | SUP-004 |
| Skardu | **6** (unchanged) | SUP-002, SUP-005, SUP-006, SUP-007, SUP-008, SUP-009 |
| Gilgit (city) | **2** (unchanged) | SUP-001, SUP-003 |

The contradictory wording in the Hunza row was removed and replaced with an explicit statement of the counting rule. This correction does **not** claim these operators serve only their recorded locality — their actual service areas remain unestablished by this research, and the notes for all three rows now say so explicitly.

## 7. SUP-010's registration-status assumption corrected

**Problem:** `government_registration_evidence` read `not-applicable-for-a-well-known-chain-property` and `licence_status` read `not-applicable` — an unsupported legal assumption that a well-known chain's affiliation exempts a specific property from government registration/licensing requirements, without any independently verified legal basis for that exemption.

**Fix:** both corrected to `not-independently-verified` / `not-checked`. The property is **not** asserted to be either licensed or unlicensed — only that its registration status was not independently checked in any pass. No new legal analysis or inference about statutory exemptions was performed, per the brief's explicit instruction. The property's strong identity corroboration and official contact details (confirmed in Pass 2) are unaffected.

## 8. Validation results

All seven CSV files re-parsed with Python's `csv` module:

- **Field-count check:** 0 mismatches across all seven files (one new mismatch was introduced and immediately caught/fixed during this pass's own edits — an unquoted comma in the new `SRC-022` row's `source_owner` field — re-validated to 0 afterward).
- **Duplicate-ID check:** 0 duplicates in `supplier_leads.csv` (11 rows), `source_register.csv` (22 rows), `accommodation_rates.csv` (6 rows).
- **NOTE-row exclusion:** confirmed `restaurant_menus.csv` has exactly 4 real business rows (`RST-001-1`–`RST-001-4`) plus exactly 1 `NOTE` row.
- **Reference resolution:** every supplier's `source_references` resolves to an existing `source_register.csv` ID; every `accommodation_rates.csv` `property_identifier` resolves to an existing supplier ID or the `price_not_found` sentinel.
- **Specific reference checks:** confirmed SUP-010 now references SRC-020; confirmed SUP-011 references both SRC-019 and SRC-021; confirmed Cafe De Hunza's URL (`https://cafedehunza.com/`) is registered under SRC-022.
- **Clean-name check:** confirmed programmatically that every `property_name` in `accommodation_rates.csv` and the `canonical_business_name` for SUP-010/SUP-011 in `supplier_leads.csv` contain short, clean names only (16–18 characters), not explanatory paragraphs.
- **Operator-count reproducibility:** confirmed the Hunza (1), Skardu (6), and Gilgit (2) counts are directly reproducible from the supplier records' recorded localities under the documented counting rule.

## 9. Final counts after Pass 2.2

- Supplier leads: **11**.
- Source-register records: **22**.
- Restaurant records: **4** real records across one business (Cafe De Hunza), plus **1** explanatory NOTE.
- Accommodation-rate records: **6**.
- Competitor matrix rows: **9**.
- Tour quotations: **0** actual quotations, plus **1** explanatory NOTE (unchanged — out of scope for Pass 2.2).
- Competitor platforms visited: **5** (unchanged — out of scope for Pass 2.2).

## 10. Unresolved issues (honestly reported, not started or resolved)

- Whether TripMarshals itself collects payment past its sign-in wall — unchanged from Pass 2.1, not investigated further.
- SUP-006/SUP-007 possible-duplicate relationship — **not investigated**; PATO re-verification is explicitly out of scope for Pass 2.2 and is the next, separate pass.
- SUP-009's website/name mismatch — **not investigated**, same reason.
- The ten named GB e-tourism lead properties — remain unverified.
- Tour-quotation capture — not performed.
- Restaurant research outside Gilgit-Baltistan — not performed.
- Most `destination_coverage.csv` rows outside Hunza/Skardu/Gilgit — not re-verified.

No file outside this pass's eight-file permitted scope was required for any of these corrections; `tour_quotations.csv` was inspected but found to need no change and was left untouched.

---

# Pass 3 — PATO Operator Re-verification & Supplier Identity Audit

**Status (as originally written): local, uncommitted, awaiting independent review.** Not part of commit `143d52cce05bc451a10efcb44fb51a925522b78c` or any earlier commit. Performed as the dedicated PATO re-verification pass explicitly deferred at the close of Pass 2.2. Date: 2026-12-13. *(Updated, Pass 3.1: this pass and Pass 3.1 were subsequently reviewed and published together — see the Pass 3.1 section below for the final, accurate historical sequence.)*

**Historical sequence, for the record:** Pass 2 → `ad13412ed6b1c0da60fb547dc388bbd1bea5f91e` → Pass 2.1 → `2fa18040b3ab76ede82340a398570e16d88cbfad` → Pass 2.2 → `143d52cce05bc451a10efcb44fb51a925522b78c` → Pass 3 (local) → Pass 3.1 (local) → **published together as the Phase 10J research-closeout commit.**

Scope: SUP-001 through SUP-009 only. No new supplier discovery, no restaurant/accommodation/competitor edits, no supplier or government contact, no application code or deployment changes.

## 1. Re-verified the PATO directory (`SRC-011`)

Reopened `https://www.pato.org.pk/members-directory/` directly and re-extracted the full entry text for all nine suppliers. All nine remain `currently_listed_on_pato`, with the same business name, DTS licence number, and PATO registration number as Pass 1/2. Full fields (contact name, designation, PTCL/mobile/WhatsApp, email, address, website) were captured for every supplier, correcting several incomplete extractions from earlier passes (see §2).

## 2. Website misattribution errors found and corrected

Reading the full surrounding directory text (not just each business's own block) surfaced two real Pass 1/2 data errors, both caused by picking up an alphabetically-adjacent PATO entry's contact block instead of the target business's own:

- **SUP-006** (Adventure Tours Pakistan, Skardu): the website previously recorded, `www.adventurertreks.pk`, actually belongs to a different, unrelated PATO member — "Adventurer Treks and Tours," a Lahore business (DTS Licence LHR-9428, PATO Reg. 159, Contact Omar Javaid) listed immediately before SUP-006 in the directory. SUP-006's own PATO-listed website is `www.atp.com.pk`. As a consequence, **SUP-007**'s previously-recorded website, `www.atp.com.pk`, was also wrong — it belongs to SUP-006, not SUP-007. PATO's current page shows SUP-007 has no website field at all (`Website: –`); SUP-007's email is `info@discoverpakistan.com`.
- **SUP-009** (Alpine Adventure Guides): the website previously recorded, `www.alhayat.com.pk`, actually belongs to a different, unrelated PATO member — "Al Hayat Travels & Tours," a Lahore business (DTS Licence ID-2451, PATO Reg. 305) listed immediately before SUP-009. SUP-009's own PATO-listed website is `www.adventureguide.com.pk` — opened directly and confirmed to match the business name, phone, email, and licence number exactly (see §4).

Two further corrections:

- **SUP-003**: the Pass 1/2 CSV recorded `adventurecenter.pk` as its website, "as stated" — in fact PATO's current page shows no website field at all for this business; the earlier value was inferred from the business's own email domain, not from an actual PATO-displayed field. Withdrawn.
- **SUP-005**: the Pass 1/2 CSV recorded `not-disclosed` for both website and contact fields — in fact PATO's own page has always fully displayed them (website `adventurekarakoram.com`, full PTCL/mobile/WhatsApp/email). This was an incomplete extraction, now corrected with full fields captured.

## 3. Independent website inspection — results per supplier

| Supplier | Website inspected | Outcome |
|---|---|---|
| SUP-001 | `activetourspakistan.com` | Live; licence no., email, mobile all cross-match PATO exactly; linked Facebook page found |
| SUP-002 | `adventurebaltistantours.com` | **Domain does not resolve** (DNS failure) |
| SUP-003 | *(none — PATO shows no website field)* | n/a |
| SUP-004 | `adventurehunza.com` | Live, name-matching |
| SUP-005 | `adventurekarakoram.com` | Live, name-matching, full PATO contact fields now captured |
| SUP-006 | `atp.com.pk` | **Inaccessible** — SSL error (HTTPS), HTTP 403 (HTTP) |
| SUP-007 | *(none per PATO)*; email domain `discoverpakistan.com` inspected | Live but differently-branded ("Discover Pakistan Holidays"); does not show SUP-007's name/address — single-source-only via email domain |
| SUP-008 | `atap.com.pk` | Live; page title names "Adventure Trips Advisor Pakistan" — corrects Pass 1/2's "no website found" |
| SUP-009 | `adventureguide.com.pk` (corrected domain) | Live; exact match on phone, email, licence number — resolves the domain-mismatch flag |

## 4. SUP-009 domain mismatch — resolved

`adventureguide.com.pk` was opened directly: page title "Home - Alpine Adventure Guides Pakistan"; phone `+92 333 988 1713` (= PATO's `03339881713`); email `climb@adventureguide.com.pk` (exact PATO match); "Licence: 1608" shown directly on the page (= PATO's DTS Licence ID-1608); linked Facebook (`facebook.com/AAG.Pakistan`) and Instagram (`aag.pakistan`). **Outcome: `official_website_relationship_confirmed`.** The Pass 1/2 flag was a research misattribution (the wrong adjacent PATO entry's domain), not a genuine business inconsistency.

## 5. SUP-006 / SUP-007 identity investigation — resolved

Distinct named principals (Naiknam Karim, President vs. Ashraf Aman, Managing Director), distinct DTS licence numbers (ID-210 vs ID-1411), distinct PATO registration numbers (001 vs 69), distinct phone/WhatsApp numbers, distinct email domains (`atp.com.pk` vs `discoverpakistan.com`) — but an essentially identical street address (Hameed Gar Road, Kashu Bagh, near PTDC Motel, Skardu). SUP-006's own website could not be reached (403/SSL error). SUP-007's email-domain website is live but does not display SUP-007's name or address.

**Outcome: `distinct_businesses_supported`.** The shared address remains an open, unresolved ambiguity (plausibly a shared office compound common in Skardu's small tourism-office cluster) — not evidence of a single legal entity. Both supplier IDs preserved unmerged, per the brief's explicit instruction.

## 6. Government licence verification — unchanged limitation

- `https://www.dtsgb.gog.pk/` and `/directory/hotels` (`SRC-003`): retried directly; both still return HTTP 522 (Cloudflare connection timeout), identical to Pass 1/2.
- `https://e-tourism.visitgilgitbaltistan.gov.pk/plan-trip/operators` (`SRC-015`): retried directly; still loads successfully and still returns "No registered operators found matching search parameters" — the same real, empty result as Pass 2.
- **Result:** for all nine suppliers, `licence_status` is recorded as `government_source_inaccessible`. No licence was confirmed current or expired; the register's inaccessibility/emptiness is never treated as proof of being unlicensed.

## 7. Source-register additions

Nine new entries, `SRC-023` through `SRC-031` (five confirmed-matching official websites — SUP-001/004/005/008/009; one ambiguous email-domain lead — SUP-007; three negative/corrective findings — SUP-002's dead domain, SUP-006's inaccessible domain, and the Lahore business formerly misattributed to SUP-006). `SRC-003`, `SRC-011`, and `SRC-015` were reused (not duplicated) with updated inspection dates and notes. Source-register total: **31** (was 22 after Pass 2.2).

## 8. Preflight documentation corrections applied

- **Instagram terminology**: the report's record of "2 Instagram profiles researched" was corrected to explicitly distinguish one confirmed official business profile (`@hunzaserenahotel`) from one Instagram **hashtag discovery page** (not a business profile) on which the unverified handle `triptasiatravel` was observed.
- **SRC-020/SRC-022 history**: confirmed already correctly stated in both documents — `SRC-020` was created in Pass 2 (official Hunza Serena Hotel Instagram); Pass 2.2 only added the missing reference to it from SUP-010, and separately created `SRC-022` (Cafe De Hunza). No correction was needed; verified, not rewritten.

## 9. Validation results

All seven CSVs re-parsed with Python's `csv` module: 0 field-count mismatches, 0 duplicate IDs. `supplier_leads.csv` unchanged at 11 rows (SUP-001–SUP-011 stable, no renumbering/merging). `source_register.csv` now 31 rows (was 22). All nine PATO suppliers have an explicit Pass 3 assessment. No unsupported `licensed`, `unlicensed`, `partner`, or `verified` status was introduced — all licence fields use evidence-based values (`government_source_inaccessible`, `pato_stated_number_only`). `destination_coverage.csv` was inspected and found to need **no change** — no supplier's primary recorded locality changed this pass, so Hunza (1), Skardu (6), and Gilgit (2) remain correct under the existing Pass 2.2 counting rule. `tour_quotations.csv` and `accommodation_rates.csv` were inspected and found to need no change; `competitor_matrix.csv` and `restaurant_menus.csv` were not touched.

## 10. Unresolved after Pass 3

Current government licence validity for all nine suppliers (both public sources remain inaccessible/empty); SUP-006/SUP-007's shared address; SUP-007's relationship to `discoverpakistan.com` (email-domain-only match); SUP-002's and SUP-003's single-source identities. None of these are resolvable without contacting a supplier or government department, both out of scope for this pass.

## 11. Git status

All of the above was left as **local, uncommitted working-tree changes** at the time this pass's stop condition was reached — no commit, no push beyond what validation required. *(Updated, Pass 3.1: subsequently committed together with Pass 3.1 as the Phase 10J research-closeout commit — see the Pass 3.1 section below.)*

---

# Pass 3.1 — SUP-005 licence discrepancy, SUP-003 website, and final research closeout

Small follow-on corrections after independent review of the Pass 3 findings, not a new research campaign. Date: 2026-12-13. Still **local/uncommitted at the time this section was written** — committed together with the rest of Phase 10J's closing research in a single research-only commit (`docs(research): close Phase 10J supplier verification`), per this task's Stage A instructions.

**Historical sequence, for the record:** Pass 2 → `ad13412` → Pass 2.1 → `2fa1804` → Pass 2.2 → `143d52c` → Pass 3 (local) → **Pass 3.1 (this section, local) → committed together as the Phase 10J research-closeout commit.**

## 1. SUP-005 — Adventure Karakoram licence-identifier discrepancy

PATO's live directory: `DTS Licence NO: ID-3540` (unchanged, reconfirmed). The business's own official website (`adventurekarakoram.com`) displays `Govt License ID: 2540` directly on its homepage — confirmed the same business via an exact phone-number match (`+92 346 8485666` = PATO's `0346-8485666`). A secondary directory, Asaan Safar (`asaansafar.pk`, which states its listings come from the DTS register), independently shows the same business (matching address, email, and phone) with licence number `ID-2540`, agreeing with the company's own site, not with PATO.

**Classified as `licence_identifier_discrepancy`.** PATO's number is preserved in its own evidentiary context; the company-website/Asaan-Safar number is recorded separately. Neither number is asserted current or invalid. Government licence validity for SUP-005 remains `not-independently-verified`. Asaan Safar's claim to source from the official DTS register was not itself independently verified against the government register (which remains inaccessible). No business or government department was contacted.

## 2. SUP-003 — Adventure Center Pakistan official website

A separate website, `https://adventurecenter.com.pk/`, was opened and inspected (Home, About, Contact Us, footer). It independently cross-matches PATO's SUP-003 record exactly on address (Jutial, Gilgit, office 07), phone (`+92-5811458809`), and DTS licence number (footer: "License ID: 2231") — **no discrepancy**, unlike SUP-005. No inconsistent/placeholder telephone text was found. Added as `SRC-032`, referenced from SUP-003. Identity confidence upgraded to `strongly_corroborated`. PATO's own page still shows no website field for this business, unaffected by this finding.

## 3. Government sources — one final bounded check, then closed

`dtsgb.gog.pk` rechecked once more: still HTTP 522. The e-tourism portal's `/plan-trip/operators` rechecked once more: still a real, empty result. Neither retried further. **Government licence verification for all nine suppliers is now closed as a known, honestly-recorded research limitation** — not evidence of being unlicensed, and not something further research passes should keep re-attempting indefinitely.

## 4. New source-register entries

`SRC-032` (Adventure Center Pakistan's website), `SRC-033` (Adventure Karakoram's own licence claim), `SRC-034` (Asaan Safar's corroborating, non-government entry). `SRC-003` and `SRC-015` were reused with updated Pass 3.1 inspection dates/notes. Source-register total: **34** (was 31 after Pass 3).

## 5. Preflight documentation corrections — verified, not re-applied

Re-checked both documentation-accuracy items named for this closeout: (1) the Instagram-profile-vs-hashtag-discovery-page distinction was already correctly worded as of Pass 3; (2) the SRC-020 (created Pass 2) / SRC-022 (created Pass 2.2) historical attribution was already correct. No further correction was needed; both were verified directly against the live document text rather than assumed.

## 6. Final research-closeout decision

`docs/PHASE_10J_RESEARCH.md` §27 records the formal closing position: **Phase 10J research is judged complete enough to support Phase 11A's marketplace data-foundation implementation**, without claiming any supplier is verified, licensed, contracted, or ready for public listing. Unresolved items (government licence validity for all nine GB suppliers, SUP-005's licence-identifier discrepancy, SUP-006/SUP-007's shared address, SUP-007's single-source identity, SUP-002's dead-website identity) are carried forward explicitly as known limitations, not hidden or resolved by assumption.

## 7. Validation

All seven CSVs re-parsed with Python's `csv` module: 0 field-count mismatches, 0 duplicate IDs. `supplier_leads.csv` unchanged at 11 rows (SUP-001–SUP-011 stable). `source_register.csv` now 34 rows (was 31). `destination_coverage.csv` inspected and found to need no change (no primary-locality evidence changed). `accommodation_rates.csv`, `competitor_matrix.csv`, `restaurant_menus.csv`, and `tour_quotations.csv` were not touched.

## 8. Git status

This Phase 10J research work (Pass 3 and Pass 3.1 together) is committed and pushed as a single, research-only commit, separate from any Phase 11A application-code commit that follows it.
