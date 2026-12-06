// Maps API response shapes back to the exact frontend shapes that
// src/data/destinations.js / packages.js used to hard-code, and that every
// existing consumer (src/utils/domain.js, main.jsx) already expects — the
// precise inverse of server/src/scripts/seed.js's toDestinationDoc/
// toPackageDoc. Keeping this one-to-one means no other code had to change
// to switch from static arrays to live API data.

export function normalizeDestination(doc) {
  return {
    id: doc.slug,
    name: doc.name,
    region: doc.region,
    area: doc.area || '',
    coords: { lat: doc.coordinates.lat, lng: doc.coordinates.lng },
    categories: doc.categories || [],
    seasons: doc.bestSeasons || [],
    bestMonths: doc.bestMonthsNote || '',
    durationDays: [doc.estimatedDuration.minDays, doc.estimatedDuration.maxDays],
    budget: doc.budgetTier,
    styles: doc.styles || [],
    companions: doc.companions || [],
    difficulty: doc.difficulty,
    hiddenGem: Boolean(doc.hiddenGem),
    tagline: doc.tagline || '',
    overview: doc.description || [],
    highlights: doc.highlights || [],
    culture: doc.culture || '',
    food: doc.food || '',
    prep: doc.practicalInformation || [],
    relatedIds: doc.relatedDestinationSlugs || [],
  };
}

export function normalizePackage(doc) {
  return {
    id: doc.slug,
    title: doc.title,
    destinationIds: doc.destinationSlugs || [],
    operatorName: doc.operator.name,
    sourceUrl: doc.operator.sourceUrl,
    sourceCheckedAt: doc.priceVerifiedAt ? doc.priceVerifiedAt.slice(0, 10) : '',
    pricePkr: doc.priceAmount,
    priceBasis: doc.priceBasis,
    priceQualifier: doc.priceQualifier,
    durationLabel: doc.durationLabel,
    durationDays: [doc.duration.minDays, doc.duration.maxDays],
    departureContext: doc.departureContext || '',
    inclusions: doc.inclusions || [],
    exclusions: doc.exclusions || [],
    caveats: doc.caveats || [],
    membershipEligibility: doc.membershipEligibility || [],
    availabilityStatus: doc.availabilityStatus || 'not-verified',
  };
}
