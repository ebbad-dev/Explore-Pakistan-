import { Destination, DESTINATION_ENUMS } from '../../destinations/destination.model.js';

// Only explicitly selected public fields — the same discipline every
// customer-facing controller in this codebase already follows (see
// destination.controller.js). Never a raw Mongoose document, never
// `isPublished`/`featured`/admin-only metadata, never an image URL (kept
// out deliberately to keep every tool result small and bounded — the
// assistant has no way to usefully render an image in a text reply yet).
function toSearchResult(d) {
  return {
    slug: d.slug,
    name: d.name,
    region: d.region,
    tagline: d.tagline || '',
    categories: d.categories || [],
    highlights: (d.highlights || []).slice(0, 3),
  };
}

function toDetailResult(d) {
  return {
    slug: d.slug,
    name: d.name,
    region: d.region,
    area: d.area || '',
    tagline: d.tagline || '',
    description: d.description || [],
    highlights: d.highlights || [],
    culture: d.culture || '',
    food: d.food || '',
    practicalInformation: d.practicalInformation || [],
    categories: d.categories || [],
    bestSeasons: d.bestSeasons || [],
    bestMonthsNote: d.bestMonthsNote || '',
    budgetTier: d.budgetTier,
    difficulty: d.difficulty,
    estimatedDuration: d.estimatedDuration,
  };
}

// `query` only ever reaches MongoDB as the operand of `$text: { $search }`
// — never built into a `$regex` — so there is no pattern for an attacker
// to inject or make expensive; `$text` requires (and only ever receives) a
// plain string here, already enforced by the tool's Zod argument schema
// before this function is ever called.
export async function searchDestinations({ query, region, limit }) {
  const filter = { isPublished: true };
  if (region) filter.region = region;
  if (query) filter.$text = { $search: query };

  // Sorted by name, not text relevance — a stable, predictable order (the
  // brief's explicit requirement) matters more here than relevance ranking
  // for a small catalogue the model is already filtering with `region`.
  const items = await Destination.find(filter)
    .sort({ name: 1 })
    .limit(limit)
    .select('slug name region tagline categories highlights')
    .lean();

  return { items: items.map(toSearchResult), count: items.length };
}

export async function getDestinationDetails({ slug }) {
  const doc = await Destination.findOne({ slug, isPublished: true })
    .select('slug name region area tagline description highlights culture food practicalInformation categories bestSeasons bestMonthsNote budgetTier difficulty estimatedDuration')
    .lean();
  if (!doc) return { found: false, slug };
  return { found: true, destination: toDetailResult(doc) };
}

export const DESTINATION_REGION_IDS = DESTINATION_ENUMS.REGION_IDS;
