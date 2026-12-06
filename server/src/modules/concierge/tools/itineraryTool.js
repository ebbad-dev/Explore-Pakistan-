import crypto from 'node:crypto';
import { Destination } from '../../destinations/destination.model.js';
import { resolveTravelCity, straightLineKm } from './travelCities.js';
import { validateItineraryResult } from './itinerarySchema.js';

const genId = (prefix) => `${prefix}_${crypto.randomBytes(6).toString('hex')}`;

// A long-journey threshold, not a real travel-time calculation — mirrors
// the original frontend concierge's own threshold exactly
// (src/utils/domain.js's buildItinerary(), `km > 250`). Only ever used to
// decide *whether* to insert a dedicated, honestly-labeled travel day —
// never presented to the user as a verified distance or duration.
const LONG_JOURNEY_KM_THRESHOLD = 250;

function pickHighlights(destination, excludeTerms) {
  const all = destination.highlights?.length ? destination.highlights : [destination.tagline || destination.name];
  if (!excludeTerms.length) return all;
  const filtered = all.filter((h) => !excludeTerms.some((term) => h.toLowerCase().includes(term.toLowerCase())));
  // Never leaves a destination with zero content to describe just because
  // every highlight happened to match an exclusion — falls back to the
  // destination's own name/tagline rather than fabricating an activity.
  return filtered.length ? filtered : [destination.tagline || destination.name];
}

// Prefers a highlight matching a stated interest, best-effort — this only
// ever reorders real, already-filtered highlight text; it never invents
// new content.
function prioritizeByInterest(highlights, interests) {
  if (!interests.length) return highlights;
  const matchIndex = highlights.findIndex((h) => interests.some((i) => h.toLowerCase().includes(i.toLowerCase())));
  if (matchIndex <= 0) return highlights;
  const copy = [...highlights];
  const [matched] = copy.splice(matchIndex, 1);
  return [matched, ...copy];
}

function buildDestinationDays(destinations, totalDays, excludeTerms, interests) {
  const days = [];
  const share = Math.max(1, Math.floor(totalDays / destinations.length));
  destinations.forEach((d, i) => {
    const n = i === destinations.length - 1 ? totalDays - share * (destinations.length - 1) : share;
    const highlights = prioritizeByInterest(pickHighlights(d, excludeTerms), interests);
    for (let k = 0; k < Math.max(1, n); k += 1) {
      const highlight = highlights[k % highlights.length];
      days.push({
        id: genId('day'),
        notes: k === 0 ? `${d.name}: ${highlight}. ${d.tagline || ''}`.trim() : `${d.name}: continue exploring — ${highlights[(k + 1) % highlights.length]}.`,
        stops: [{ id: genId('stop'), destinationSlug: d.slug, note: highlight.slice(0, 160) }],
      });
    }
  });
  return days.slice(0, Math.max(totalDays, 1));
}

// Builds the canonical budget block (brief §11) — never computed here
// from invented figures. `amount` is only ever the user-stated target
// they mentioned, carried through as an unverified figure, explicitly
// marked `isEstimate: true`; this tool does not call calculate_trip_budget
// itself (the model calls that separately when it has real package
// prices to combine), so it never claims a confirmed total of its own.
function buildBudgetBlock(budgetAmount) {
  if (budgetAmount === undefined || budgetAmount === null) return null;
  return {
    amount: budgetAmount,
    currency: 'PKR',
    isEstimate: true,
    assumptions: ['This is the traveler\'s stated target, not a calculated or confirmed total — use calculate_trip_budget with real package prices for an actual estimate.'],
  };
}

export async function buildItinerary({ destinationSlugs, days, origin, travelerCount, budgetAmount, interests, excludeActivities }) {
  const found = await Destination.find({ slug: { $in: destinationSlugs }, isPublished: true })
    .select('slug name tagline highlights coordinates')
    .lean();

  const bySlug = new Map(found.map((d) => [d.slug, d]));
  const ordered = destinationSlugs.map((s) => bySlug.get(s)).filter(Boolean);
  const unresolvedSlugs = destinationSlugs.filter((s) => !bySlug.has(s));

  if (!ordered.length) {
    return {
      built: false,
      unresolvedSlugs,
      message: 'None of the requested destinations could be found or are not currently published.',
    };
  }

  const excludeTerms = excludeActivities || [];
  const interestTerms = interests || [];
  const travelers = travelerCount ?? 2;

  // Resolve the starting city against the small, known list only — never
  // guesses coordinates for an unrecognized place name (brief §7).
  const city = resolveTravelCity(origin);
  let remainingDays = days;
  const resultDays = [];
  let travelNotice = null;

  if (origin && !city) {
    travelNotice = `Starting city "${origin}" is noted, but reliable distance data is only available for a small set of cities (Islamabad, Lahore, Karachi, Peshawar, Multan) — travel time has not been calculated.`;
  } else if (city) {
    const farDestination = ordered.find((d) => d.coordinates && straightLineKm(city, d.coordinates) > LONG_JOURNEY_KM_THRESHOLD);
    if (farDestination && days >= 2) {
      resultDays.push({
        id: genId('day'),
        notes: `Travel from ${city.name} toward ${farDestination.name}. The straight-line distance suggests a long journey — actual road or flight time has not been verified and should be confirmed closer to your dates.`,
        stops: [],
      });
      remainingDays -= 1;
      travelNotice = 'A dedicated travel day was added based on straight-line distance only — this is not a verified driving/flight duration.';
    }
  }

  resultDays.push(...buildDestinationDays(ordered, Math.max(1, remainingDays), excludeTerms, interestTerms));
  // The travel day (if any) counts toward `days`, so the total must still
  // equal the requested duration exactly — trims or pads the destination
  // portion rather than ever returning a day count that silently
  // disagrees with what was asked for.
  while (resultDays.length > days) resultDays.pop();
  while (resultDays.length < days) {
    const last = ordered[ordered.length - 1];
    const highlights = pickHighlights(last, excludeTerms);
    resultDays.push({
      id: genId('day'),
      notes: `${last.name}: continue exploring — ${highlights[resultDays.length % highlights.length]}.`,
      stops: [{ id: genId('stop'), destinationSlug: last.slug, note: highlights[resultDays.length % highlights.length].slice(0, 160) }],
    });
  }

  const titleNames = ordered.map((d) => d.name).join(' and ');
  const candidate = {
    title: `${titleNames} — ${days} day${days > 1 ? 's' : ''}`.slice(0, 80),
    origin: origin || '',
    durationDays: days,
    travelerCount: travelers,
    destinationSlugs: ordered.map((d) => d.slug),
    days: resultDays.map((d, i) => ({ ...d, dayNumber: i + 1 })),
    budget: buildBudgetBlock(budgetAmount),
    travelNotice,
  };

  // Never lets a partially-invalid itinerary escape — if construction
  // above has a bug, this throws and the tool registry's own catch-all
  // reports a safe failure, rather than returning malformed data as if it
  // were a success (brief §8's "do not return a partially invalid
  // itinerary").
  const itinerary = validateItineraryResult(candidate);

  return {
    built: true,
    itinerary,
    unresolvedSlugs,
    note: 'This is an unsaved proposal — nothing has been booked or saved as a trip.',
  };
}
