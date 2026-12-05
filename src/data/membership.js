// Membership plans. Extracted from src/main.jsx (Phase 1) — content unchanged.

export const MEMBERSHIP_PLANS = [
  {
    id: 'explorer',
    name: 'Explorer',
    pricePkr: 0,
    period: 'free',
    discountRate: 0,
    limits: { trips: 3, collections: 2 },
    summary: 'Everything you need to discover and plan your first journeys.',
    benefits: ['Save unlimited favourites', 'Up to 3 trip plans', 'Up to 2 named collections', 'Quiz, concierge and comparison tools', 'Discovery passport'],
  },
  {
    id: 'plus',
    name: 'Explorer Plus',
    pricePkr: 1499,
    period: 'year',
    discountRate: 0.05,
    limits: { trips: Infinity, collections: Infinity },
    summary: 'For regular travellers who plan several trips a year.',
    benefits: ['Everything in Explorer', 'Unlimited trip plans and collections', 'Proposed 5% member saving on eligible packages', 'Plus badge on your passport'],
  },
  {
    id: 'trailblazer',
    name: 'Trailblazer',
    pricePkr: 3999,
    period: 'year',
    discountRate: 0.1,
    limits: { trips: Infinity, collections: Infinity },
    summary: 'For people who want to see every province.',
    benefits: ['Everything in Explorer Plus', 'Proposed 10% member saving on eligible packages', 'Eligibility on a wider set of packages', 'Regional passport challenges'],
  },
];

