// Tour packages dataset (11 entries: 9 via the ttPackage() factory for
// Travelon Today, 2 raw objects for Pakistan Tour N Travel and Paramount
// Adventure Club). Extracted from src/main.jsx (Phase 1) — content unchanged.

export const PRICE_SNAPSHOT_DATE = '2026-10-27';

// Tour package snapshot
const TT_SOURCE = 'https://travelontoday.com/';
const TT_INCLUSIONS = [
  'AC bus transport from Lahore or Islamabad on a group departure',
  'Hotel accommodation',
  'Daily breakfast',
  'Local guide and the listed sightseeing itinerary',
];
const TT_EXCLUSIONS = [
  'Lunch, dinner and personal expenses unless the selected itinerary says otherwise',
  'Entry tickets, permits and optional activities unless explicitly listed as included',
];
const TT_CAVEATS = [
  'Advertised starting price per person on a group departure; the exact itinerary, hotel category, group size and departure date affect the final quote.',
  'Travelon Today says rates may change with fuel costs. Confirm the final price, itinerary, inclusions and availability with the operator before paying.',
];
const ttPackage = (id, title, destinationIds, pricePkr, durationLabel, durationDays, membershipEligibility = [], sourcePath) => ({
  id,
  title,
  destinationIds,
  operatorName: 'Travelon Today',
  sourceUrl: sourcePath ? `${TT_SOURCE}${sourcePath}` : TT_SOURCE,
  sourceCheckedAt: PRICE_SNAPSHOT_DATE,
  pricePkr,
  priceBasis: 'per-person',
  priceQualifier: 'starting-from',
  durationLabel,
  durationDays,
  departureContext: 'Lahore or Islamabad; advertised group departure by road',
  inclusions: TT_INCLUSIONS,
  exclusions: TT_EXCLUSIONS,
  caveats: TT_CAVEATS,
  membershipEligibility,
  availabilityStatus: 'not-verified',
});

export const TOUR_PACKAGES = [
  ttPackage('tt-hunza', 'Hunza Valley tour', ['hunza'], 28500, '5–7 days', [5, 7], ['plus', 'trailblazer'], 'hunza-valley-tour-packages/'),
  ttPackage('tt-skardu', 'Skardu tour', ['skardu'], 32500, '6–8 days', [6, 8], ['plus', 'trailblazer'], 'skardu-tour-packages/'),
  ttPackage('tt-hunza-skardu', 'Hunza + Skardu tour', ['hunza', 'skardu'], 46500, '8–10 days', [8, 10], ['plus', 'trailblazer'], 'hunza-skardu-tour-packages/'),
  ttPackage('tt-fairy-meadows', 'Fairy Meadows tour', ['fairy-meadows'], 27500, '5–7 days', [5, 7], ['trailblazer'], 'fairy-meadows-tour-packages/'),
  ttPackage('tt-naran', 'Naran Kaghan tour', ['naran-kaghan'], 17500, '3–5 days', [3, 5], ['trailblazer'], 'naran-kaghan-tour-packages/'),
  ttPackage('tt-swat-kalam', 'Swat Kalam tour', ['swat-kalam'], 17500, '3–5 days', [3, 5], [], 'swat-kalam-tour-packages/'),
  ttPackage('tt-neelum', 'Neelum Valley tour', ['neelum'], 18500, '3–5 days', [3, 5], [], 'neelum-valley-tour-packages/'),
  ttPackage('tt-kumrat', 'Kumrat Valley tour', ['kumrat'], 19500, '3–5 days', [3, 5], [], 'kumrat-valley-tour-packages/'),
  ttPackage('tt-murree', 'Murree & Galiyat tour', ['murree-galiyat'], 12500, '2–4 days', [2, 4], [], 'murree-tour-packages/'),
  {
    id: 'ptt-lahore',
    title: 'Lahore guided city tour',
    destinationIds: ['lahore'],
    operatorName: 'Pakistan Tour N Travel',
    sourceUrl: 'https://pakistantourntravel.com/lahore-city-tour-packages/',
    sourceCheckedAt: PRICE_SNAPSHOT_DATE,
    pricePkr: 20000,
    priceBasis: 'per-person',
    priceQualifier: 'starting-from',
    durationLabel: '1 day (about 10 hours)',
    durationDays: [1, 1],
    departureContext: 'Private Lahore tour; PKR 20,000/person is the published 6–10-person tier',
    inclusions: ['Private AC transport', 'English/Urdu-speaking guide', 'Listed sightseeing and entry tickets for the selected itinerary', 'Water and listed local experience inclusions'],
    exclusions: ['Meals not stated in the selected itinerary', 'Personal shopping, tips and optional activities'],
    caveats: ['The operator lists PKR 30,000/person for 1–2 people, PKR 25,000/person for 3–5 people and PKR 20,000/person for 6–10 people for its 1-day tour.', 'Confirm the exact itinerary, group-size tier, inclusions and dates directly with the operator.'],
    membershipEligibility: [],
    availabilityStatus: 'not-verified',
  },
  {
    id: 'pac-swat',
    title: 'Swat Valley 5-day tour (economy, group of 5–6)',
    destinationIds: ['swat-kalam'],
    operatorName: 'Paramount Adventure Club',
    sourceUrl: 'https://www.paramount.pk/pc_tour/swat-valley-5d/',
    sourceCheckedAt: PRICE_SNAPSHOT_DATE,
    pricePkr: 22000,
    priceBasis: 'per-person',
    priceQualifier: 'fixed-published-rate',
    durationLabel: '5 days / 4 nights',
    durationDays: [5, 5],
    departureContext: 'Islamabad–Islamabad for a group of 5–6 using a BR-V; Lahore pickup adds PKR 3,000/person',
    inclusions: ['AC vehicle', 'Hotel accommodation', 'Jeep as specified in the itinerary', 'Breakfast', 'Fuel and toll tax', 'Driver food and accommodation'],
    exclusions: ['Lunch and dinner', 'Entry tickets and optional activities', 'Personal insurance, medical evacuation/rescue and personal expenses'],
    caveats: ['PKR 22,000/person is the economy option for a group of 5–6 departing Islamabad; the source adds PKR 3,000/person for Lahore pickup.', 'Other group sizes, vehicles and hotel tiers have different rates. Confirm the final amount and dates with the operator.'],
    membershipEligibility: [],
    availabilityStatus: 'not-verified',
  },
];
