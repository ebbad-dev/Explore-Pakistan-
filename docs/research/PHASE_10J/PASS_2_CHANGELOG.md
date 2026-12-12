# Phase 10J — Pass 2 Changelog

Supplier Research Expansion, Data Validation & Market Verification. Research-only; nothing in this phase was committed or pushed. All work is local, uncommitted file changes awaiting user review per the phase's stop condition.

Date of research: 2026-12-12. Baseline: `origin/main` at commit `df85a218b8cef9926bf74c65a9f6bc38809e8614` (unchanged by this pass).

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
