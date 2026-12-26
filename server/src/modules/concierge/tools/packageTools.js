import { Package } from '../../packages/package.model.js';
import { escapeRegex } from '../../../utils/escapeRegex.js';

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
    // Always present in the result precisely so the model has an explicit
    bookingMode: p.bookingMode,
  };
}

export async function searchPackages({ query, destinationSlug, limit }) {
  const filter = { isPublished: true };
  if (destinationSlug) filter.destinationSlugs = destinationSlug;
  if (query) filter.title = { $regex: escapeRegex(query), $options: 'i' };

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
