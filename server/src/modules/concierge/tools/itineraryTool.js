import { Destination } from '../../destinations/destination.model.js';

// A backend-native re-implementation of src/utils/domain.js's
// buildItinerary() core day-splitting/highlight-rotation logic — not an
// import of that module (see budgetTool.js's comment on why: domain.js
// and everything it transitively imports pulls in `lucide-react`, a
// frontend package with no backend use).
//
// Deliberate, disclosed simplification: the frontend version also inserts
// an extra "travel north"/"return" day when a selected destination is far
// from a named starting city, using `CITIES`/`haversineKm`. This tool has
// no starting-city input and does not reproduce that distance-based
// embellishment — duplicating the CITIES coordinate table here, just to
// partially replicate one piece of frontend-only behavior, risks the two
// copies silently drifting apart. The even day-split and per-destination
// highlight rotation — the part that actually varies by destination and
// is worth testing for parity — is preserved exactly.
function buildItineraryPure(destinations, totalDays) {
  const days = [];
  if (!destinations.length) return days;
  const share = Math.max(1, Math.floor(totalDays / destinations.length));
  destinations.forEach((d, i) => {
    const n = i === destinations.length - 1 ? totalDays - share * (destinations.length - 1) : share;
    for (let k = 0; k < Math.max(1, n); k += 1) {
      const highlights = d.highlights?.length ? d.highlights : [d.tagline || d.name];
      const highlight = highlights[k % highlights.length];
      days.push({
        title: `${d.name}: ${highlight}`,
        destinationSlug: d.slug,
        detail: k === 0 ? (d.tagline || '') : `Continue exploring — ${highlights[(k + 1) % highlights.length]}.`,
      });
    }
  });
  return days.slice(0, Math.max(totalDays, 1));
}

export async function buildItinerary({ destinationSlugs, days }) {
  const found = await Destination.find({ slug: { $in: destinationSlugs }, isPublished: true })
    .select('slug name tagline highlights')
    .lean();

  // Preserve the caller's requested order rather than whatever order
  // MongoDB happens to return — matters for which destination gets the
  // itinerary's remaining-days remainder.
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

  const itineraryDays = buildItineraryPure(ordered, days);
  return {
    built: true,
    days: itineraryDays,
    unresolvedSlugs,
    note: 'This is an unsaved proposal — day order and activity grouping are suggestions, not confirmed journey times, opening hours, or road conditions.',
  };
}
