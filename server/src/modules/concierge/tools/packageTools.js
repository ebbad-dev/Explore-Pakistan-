import { Package } from '../../packages/package.model.js';

// Escapes every regex-metacharacter in `str` so it can only ever match as
// a literal substring — never as a pattern, so there is no backtracking
// surface for a ReDoS attempt and no way for a crafted query to change
// what the pattern matches. The existing public `GET /packages?q=` route
// (package.controller.js) does not do this today (a pre-existing,
// unrelated gap this milestone does not touch) — this tool deliberately
// does not repeat that gap.
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toSearchResult(p) {
  return {
    slug: p.slug,
    title: p.title,
    destinationSlugs: p.destinationSlugs,
    priceAmount: p.priceAmount,
    currency: p.currency,
    priceBasis: p.priceBasis,
    priceQualifier: p.priceQualifier,
    durationLabel: p.durationLabel,
    availabilityStatus: p.availabilityStatus,
  };
}

function toDetailResult(p) {
  return {
    slug: p.slug,
    title: p.title,
    destinationSlugs: p.destinationSlugs,
    operatorName: p.operator?.name,
    priceAmount: p.priceAmount,
    currency: p.currency,
    priceBasis: p.priceBasis,
    priceQualifier: p.priceQualifier,
    durationLabel: p.durationLabel,
    departureContext: p.departureContext || '',
    inclusions: p.inclusions || [],
    exclusions: p.exclusions || [],
    caveats: p.caveats || [],
    availabilityStatus: p.availabilityStatus,
    // Always present in the result precisely so the model has an explicit,
    // grounded fact to point to instead of ever inferring a reservation
    // was made (brief §9's "must not say a package has been reserved,
    // purchased, or confirmed").
    bookingMode: p.bookingMode,
  };
}

export async function searchPackages({ query, destinationSlug, limit }) {
  const filter = { isPublished: true };
  if (destinationSlug) filter.destinationSlugs = destinationSlug;
  if (query) filter.title = { $regex: escapeRegExp(query), $options: 'i' };

  const items = await Package.find(filter)
    .sort({ priceAmount: 1 })
    .limit(limit)
    .select('slug title destinationSlugs priceAmount currency priceBasis priceQualifier durationLabel availabilityStatus')
    .lean();

  return { items: items.map(toSearchResult), count: items.length };
}

export async function getPackageDetails({ slug }) {
  const doc = await Package.findOne({ slug, isPublished: true })
    .select('slug title destinationSlugs operator priceAmount currency priceBasis priceQualifier durationLabel departureContext inclusions exclusions caveats availabilityStatus bookingMode')
    .lean();
  if (!doc) return { found: false, slug };
  return { found: true, package: toDetailResult(doc) };
}
