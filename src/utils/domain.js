// Core domain/business logic — pure functions, independent of React.
// Extracted from src/main.jsx (Phase 1) — behavior unchanged.
// Covers: entity lookups, Maps URL builders, distance/filtering/sorting/
// ranking, budget & member pricing, trip helpers, packing-list rules,
// and the concierge's rule-based response engine.
import { DESTINATIONS } from '../data/destinations.js';
import { TOUR_PACKAGES } from '../data/packages.js';
import { STORIES, STORY_CATEGORIES } from '../data/stories.js';
import { MEMBERSHIP_PLANS } from '../data/membership.js';
import { PACKING_RULES } from '../data/content.js';
import { REGIONS, CATEGORIES, SEASONS, DIFFICULTIES, DURATIONS, CITIES } from '../data/taxonomy.js';
import { uid, formatPkr, labelOf, regionName, toNumber, durationLabel } from './format.js';
import { Bed, Car, Receipt, Ticket, Utensils, Wallet } from 'lucide-react';

export const PRICE_BASIS_LABEL = {
  'per-person': 'per person',
  'per-couple': 'per couple',
  'per-vehicle': 'per vehicle',
  'per-group': 'per group',
  'not-stated': 'basis not stated by operator',
};

// Recommendation & Planning Logic

export const getDestination = (id) => DESTINATIONS.find((d) => d.id === id);
export const getPackage = (id) => TOUR_PACKAGES.find((p) => p.id === id);
export const getStory = (id) => STORIES.find((s) => s.id === id);
export const getPlan = (id) => MEMBERSHIP_PLANS.find((p) => p.id === id) || MEMBERSHIP_PLANS[0];
export const packagesFor = (destinationId) => TOUR_PACKAGES.filter((p) => p.destinationIds.includes(destinationId));
// Lowest price helper
export const lowestPrice = (destinationId) => {
  const prices = packagesFor(destinationId).map((p) => p.pricePkr).filter(Number.isFinite);
  return prices.length ? Math.min(...prices) : null;
};

/** Google Maps URLs (no key needed). */
export const mapsSearchUrl = ({ lat, lng }) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
export const mapsDirectionsUrl = (dest, origin) =>
  `https://www.google.com/maps/dir/?api=1&destination=${dest.lat},${dest.lng}${origin ? `&origin=${encodeURIComponent(origin)}` : ''}`;
// Multi-stop route helper
export const mapsRouteUrl = (originName, coordsList) => {
  if (!coordsList.length) return null;
  const last = coordsList[coordsList.length - 1];
  const waypoints = coordsList.slice(0, -1).slice(0, 9).map((c) => `${c.lat},${c.lng}`).join('|');
  return `https://www.google.com/maps/dir/?api=1${originName ? `&origin=${encodeURIComponent(`${originName}, Pakistan`)}` : ''}&destination=${last.lat},${last.lng}${waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ''}`;
};

// Straight-line distance
export function haversineKm(a, b) {
  const R = 6371;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/* ---------- Explore: filtering and sorting ---------- */
export const EMPTY_FILTERS = { q: '', region: [], category: [], season: [], duration: [], budget: [], style: [], companions: [], difficulty: [], hidden: false };
export const FILTER_KEYS = ['region', 'category', 'season', 'duration', 'budget', 'style', 'companions', 'difficulty'];

export function matchesQuery(d, q) {
  if (!q) return true;
  const hay = [d.name, d.area, regionName(d.region), d.tagline, ...d.categories, ...d.highlights].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((term) => hay.includes(term));
}

export function filterDestinations(list, f) {
  return list.filter((d) => {
    if (!matchesQuery(d, f.q)) return false;
    if (f.region.length && !f.region.includes(d.region)) return false;
    if (f.category.length && !f.category.some((c) => d.categories.includes(c))) return false;
    if (f.season.length && !f.season.some((s) => d.seasons.includes(s))) return false;
    if (f.duration.length && !f.duration.some((id) => {
      const r = DURATIONS.find((x) => x.id === id);
      return d.durationDays[0] <= r.max && d.durationDays[1] >= r.min;
    })) return false;
    if (f.budget.length && !f.budget.includes(d.budget)) return false;
    if (f.style.length && !f.style.some((s) => d.styles.includes(s))) return false;
    if (f.companions.length && !f.companions.some((c) => d.companions.includes(c))) return false;
    if (f.difficulty.length && !f.difficulty.includes(d.difficulty)) return false;
    if (f.hidden && !d.hiddenGem) return false;
    return true;
  });
}

export function sortDestinations(list, sort) {
  const copy = [...list];
  if (sort === 'name') return copy.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 'price') {
    // Destinations without a sourced price go last — they are never treated as PKR 0.
    return copy.sort((a, b) => {
      const pa = lowestPrice(a.id);
      const pb = lowestPrice(b.id);
      if (pa == null && pb == null) return a.name.localeCompare(b.name);
      if (pa == null) return 1;
      if (pb == null) return -1;
      return pa - pb;
    });
  }
  return copy; // "relevance" keeps the editorial order of DESTINATIONS
}

// Filters URL sync
export function filtersFromParams(params) {
  const f = { ...EMPTY_FILTERS, q: params.get('q') || '', hidden: params.get('hidden') === '1' };
  FILTER_KEYS.forEach((k) => {
    const v = params.get(k);
    f[k] = v ? v.split(',').filter(Boolean) : [];
  });
  return f;
}
export function filtersToParams(f, extra = {}) {
  const p = {};
  if (f.q) p.q = f.q;
  FILTER_KEYS.forEach((k) => { if (f[k].length) p[k] = f[k].join(','); });
  if (f.hidden) p.hidden = '1';
  Object.entries(extra).forEach(([k, v]) => { if (v) p[k] = v; });
  return p;
}

/* ---------- Global search index ---------- */
export function buildSearchResults(query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out = [];
  DESTINATIONS.forEach((d) => {
    if (matchesQuery(d, q)) out.push({ type: 'Destination', id: d.id, label: d.name, sub: regionName(d.region), to: `/destinations/${d.id}` });
  });
  REGIONS.forEach((r) => {
    if (r.name.toLowerCase().includes(q)) out.push({ type: 'Region', id: r.id, label: r.name, sub: `${DESTINATIONS.filter((d) => d.region === r.id).length} places`, to: `/explore?region=${r.id}` });
  });
  CATEGORIES.forEach((c) => {
    if (c.label.toLowerCase().includes(q) || c.id.includes(q)) out.push({ type: 'Category', id: c.id, label: c.label, sub: 'Browse places', to: `/explore?category=${c.id}` });
  });
  STORIES.forEach((s) => {
    if (`${s.title} ${s.dek} ${labelOf(STORY_CATEGORIES, s.category)}`.toLowerCase().includes(q)) out.push({ type: 'Story', id: s.id, label: s.title, sub: labelOf(STORY_CATEGORIES, s.category), to: `/stories/${s.id}` });
  });
  return out.slice(0, 12);
}

// Quiz scoring
const VIBE_MAP = {
  mountains: ['mountains', 'valleys', 'trekking'],
  history: ['heritage', 'culture'],
  calm: ['valleys', 'lakes'],
  wild: ['desert', 'coast', 'wildlife'],
  food: ['food', 'city'],
};

// rankDestinations
export function rankDestinations(answers) {
  const days = toNumber(answers.days, 0);
  const from = CITIES.find((c) => c.id === answers.from);
  const effortOrder = { easy: 0, moderate: 1, challenging: 2 };
  const results = DESTINATIONS.map((d) => {
    let score = 0;
    const reasons = [];
    const vibeCats = VIBE_MAP[answers.vibe] || [];
    const vibeHit = vibeCats.filter((c) => d.categories.includes(c));
    if (vibeHit.length) { score += 3 + vibeHit.length; reasons.push(`Strong on ${vibeHit.map((c) => labelOf(CATEGORIES, c).toLowerCase()).join(' and ')}.`); }
    const interestHit = (answers.interests || []).filter((i) => d.categories.includes(i));
    if (interestHit.length) { score += interestHit.length * 2; reasons.push(`Matches your interest in ${interestHit.map((c) => labelOf(CATEGORIES, c).toLowerCase()).join(', ')}.`); }
    if (answers.season && answers.season !== 'any') {
      if (d.seasons.includes(answers.season)) { score += 3; reasons.push(`Good in ${labelOf(SEASONS, answers.season).toLowerCase()} (best: ${d.bestMonths.split(';')[0]}).`); }
      else score -= 6;
    }
    if (days) {
      if (days >= d.durationDays[0]) { score += 2; reasons.push(`Fits in ${days <= 2 ? 'a weekend' : `${days} days`} (suggested ${durationLabel(d.durationDays)}).`); }
      else score -= 4;
    }
    if (answers.budget) {
      if (answers.budget === d.budget) score += 2;
      else if (answers.budget === 'budget' && d.budget === 'premium') score -= 2;
    }
    if (answers.budgetPkr) {
      const p = lowestPrice(d.id);
      if (p != null && p <= answers.budgetPkr) {
        score += 4;
        reasons.push(`Has tour packages within your budget (from ${formatPkr(p)}).`);
      } else if (d.budget === 'budget') {
        score += 2;
        reasons.push('Budget-friendly destination.');
      } else if (p != null && p > answers.budgetPkr * 1.3) {
        score -= 3;
      }
    }
    if (answers.group && d.companions.includes(answers.group)) {
      score += answers.group === 'family' ? 3 : 2;
      if (answers.group === 'family') reasons.push('Works well for families with easy access.');
    }
    if (answers.effort) {
      const diff = effortOrder[d.difficulty] - effortOrder[answers.effort];
      if (diff > 0) score -= 4 * diff; else score += 1;
    }
    if (from) {
      const km = haversineKm(from, d.coords);
      if (km < 300) { score += days && days <= 2 ? 4 : 2; reasons.push(`Close to ${from.name} (about ${Math.round(km / 10) * 10} km straight-line).`); }
      else if (days && days <= 2 && km > 600) score -= 4;
    }
    return { destination: d, score, reasons: reasons.slice(0, 4) };
  });
  const sorted = results.sort((a, b) => b.score - a.score);
  const topScore = sorted[0]?.score || 0;
  const isQuizDone = answers.from && answers.vibe && answers.season;
  const minScore = isQuizDone ? 8 : (topScore >= 6 ? 4 : (topScore > 0 ? Math.max(1, topScore - 2) : 0));
  const ranked = sorted.filter((r) => r.score >= minScore).slice(0, 5);
  const best = ranked[0]?.score || 0;
  return ranked.map((r) => ({
    ...r,
    fit: r.score >= 14 && r.score >= best - 1 ? 'Great fit' : r.score >= 11 ? 'Good fit' : 'Worth a look',
  }));
}

// Budget calculations
export const DEFAULT_BUDGET = { travellers: 2, days: 4, nights: 3, rooms: 1, roomRate: 0, foodPerPersonPerDay: 0, transport: 0, activities: 0, packages: 0, other: 0, contingencyPct: 10 };

// calculateBudget
export function calculateBudget(input) {
  const b = { ...DEFAULT_BUDGET, ...input };
  const travellers = Math.max(1, toNumber(b.travellers, 1));
  const accommodation = toNumber(b.roomRate) * Math.max(0, toNumber(b.nights)) * Math.max(0, toNumber(b.rooms));
  const food = toNumber(b.foodPerPersonPerDay) * travellers * Math.max(0, toNumber(b.days));
  const lines = [
    { id: 'transport', label: 'Transport', amount: toNumber(b.transport), icon: Car },
    { id: 'accommodation', label: 'Accommodation', amount: accommodation, icon: Bed },
    { id: 'food', label: 'Food', amount: food, icon: Utensils },
    { id: 'activities', label: 'Activities & entry', amount: toNumber(b.activities), icon: Ticket },
    { id: 'packages', label: 'Package fees (sourced rates)', amount: toNumber(b.packages), icon: Receipt },
    { id: 'other', label: 'Other', amount: toNumber(b.other), icon: Wallet },
  ];
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const contingency = Math.round(subtotal * (Math.max(0, toNumber(b.contingencyPct)) / 100));
  const total = subtotal + contingency;
  return { lines, subtotal, contingency, total, perPerson: Math.round(total / travellers), travellers };
}

// Member price calculation
export function memberPrice(pkg, planId) {
  const plan = getPlan(planId);
  if (!Number.isFinite(pkg.pricePkr) || !plan.discountRate || !pkg.membershipEligibility.includes(plan.id)) return null;
  const discount = Math.round(pkg.pricePkr * plan.discountRate);
  return { base: pkg.pricePkr, discount, price: pkg.pricePkr - discount, rate: plan.discountRate, plan };
}

/* ---------- Trip helpers ---------- */
export const newDay = () => ({ id: uid('day'), notes: '', stops: [] });
export const newTrip = (overrides = {}) => ({
  id: uid('trip'),
  name: 'Untitled trip',
  startCity: 'Islamabad',
  startDate: '',
  season: '',
  groupSize: 2,
  budgetTarget: 0,
  style: '',
  interests: [],
  notes: '',
  days: [newDay(), newDay(), newDay()],
  costs: { roomRate: 0, rooms: 1, foodPerPersonPerDay: 0, transport: 0, activities: 0, other: 0, contingencyPct: 10 },
  packages: [], // [{ packageId, quantity }]
  createdAt: new Date().toISOString(),
  ...overrides,
});
export const tripDestinationIds = (trip) => [...new Set(trip.days.flatMap((d) => d.stops.map((s) => s.destinationId)))];
export function tripBudget(trip) {
  const packages = (trip.packages || []).reduce((sum, p) => {
    const pkg = getPackage(p.packageId);
    return sum + (pkg ? pkg.pricePkr * Math.max(0, toNumber(p.quantity, 1)) : 0);
  }, 0);
  const days = trip.days.length;
  return calculateBudget({ ...trip.costs, travellers: trip.groupSize, days, nights: Math.max(0, days - 1), packages });
}
/** Immutable array move used by itinerary reordering. */
export const moveItem = (arr, from, to) => {
  if (to < 0 || to >= arr.length) return arr;
  const copy = [...arr];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
};

/* ---------- Packing list ---------- */
export function buildPackingList({ season, activities = [], days = 3 }) {
  const items = [...PACKING_RULES.base];
  if (season && PACKING_RULES.seasons[season]) items.push(...PACKING_RULES.seasons[season]);
  activities.forEach((a) => { if (PACKING_RULES.activities[a]) items.push(...PACKING_RULES.activities[a]); });
  if (toNumber(days) > 5) items.push(...PACKING_RULES.long);
  return [...new Set(items)].map((label) => ({ id: uid('item'), label, done: false, custom: false }));
}

// Travel Concierge engine
const MONTH_TO_SEASON = { jan: 'winter', feb: 'winter', mar: 'spring', apr: 'spring', may: 'spring', jun: 'summer', jul: 'summer', aug: 'summer', sep: 'autumn', oct: 'autumn', nov: 'autumn', dec: 'winter' };
const INTEREST_WORDS = {
  lakes: ['lake', 'lakes'], trekking: ['trek', 'hike', 'hiking', 'trail', 'walk'], heritage: ['history', 'historic', 'heritage', 'fort', 'ruins', 'ancient', 'archaeology'],
  culture: ['culture', 'cultural', 'festival', 'local'], food: ['food', 'eat', 'cuisine', 'foodie'], desert: ['desert', 'dunes', 'sand'],
  coast: ['beach', 'coast', 'sea'], wildlife: ['wildlife', 'bear', 'animals', 'birds'], mountains: ['mountain', 'mountains', 'peaks', 'snow', 'north', 'northern'],
  city: ['city', 'urban'], valleys: ['valley', 'green', 'forest'],
};
const LIVE_PATTERNS = /\b(weather|forecast|temperature|rain(ing)? (today|now)|road (status|open|closed)|is .* open|closed today|traffic|availability|available (on|dates)|seats|flight (status|times|schedule)|today'?s|right now|live)\b/i;

export function parseConciergeMessage(text) {
  const t = text.toLowerCase();
  const found = {};
  const dayMatch = t.match(/(\d+)\s*(?:-|to)?\s*(?:\d+\s*)?(day|days|night|nights)/);
  if (dayMatch) found.days = Math.min(21, Math.max(1, parseInt(dayMatch[1], 10)));
  else if (/\bweekend\b/.test(t)) found.days = 2;
  else if (/\b(a|one) week\b/.test(t)) found.days = 7;
  const budgetMatch = t.match(/(?:pkr|rs\.?|under|below|budget of|budget|around|max|for|in)\s*([\d,.]+)\s*(k|thousand|lac|lakh)?/);
  if (budgetMatch) {
    let n = toNumber(budgetMatch[1]);
    if (/k|thousand/.test(budgetMatch[2] || '')) n *= 1000;
    if (/lac|lakh/.test(budgetMatch[2] || '')) n *= 100000;
    if (n >= 1000) found.budgetPkr = n;
  }
  if (!found.budgetPkr) {
    const numMatch = t.match(/\b([1-9]\d{3,6})\b/) || t.match(/\b(\d+)\s*k\b/);
    if (numMatch) {
      let n = parseInt(numMatch[1], 10);
      if (/k/.test(numMatch[0])) n *= 1000;
      if (n >= 1000) found.budgetPkr = n;
    }
  }
  Object.entries(MONTH_TO_SEASON).forEach(([m, s]) => { if (new RegExp(`\\b${m}[a-z]*\\b`).test(t)) found.season = s; });
  SEASONS.forEach((s) => { if (t.includes(s.id)) found.season = s.id; });
  if (/\bfall\b/.test(t)) found.season = 'autumn';
  const city = CITIES.find((c) => new RegExp(`\\bfrom ${c.id}\\b`).test(t));
  if (city) found.from = city.id;
  if (/\b(family|kids|children|parents)\b/.test(t)) found.group = 'family';
  else if (/\b(couple|honeymoon|partner|wife|husband)\b/.test(t)) found.group = 'couple';
  else if (/\b(friends|group)\b/.test(t)) found.group = 'friends';
  else if (/\b(solo|alone|myself)\b/.test(t)) found.group = 'solo';
  const groupSize = t.match(/(\d+)\s*(people|persons|travellers|travelers|of us|adults)/);
  if (groupSize) found.groupSize = parseInt(groupSize[1], 10);
  const interests = Object.entries(INTEREST_WORDS).filter(([, words]) => words.some((w) => new RegExp(`\\b${w}\\b`).test(t))).map(([k]) => k);
  if (interests.length) found.interests = interests;
  if (/\b(relaxed|slow|easy|gentle)\b/.test(t)) found.pace = 'easy';
  if (/\b(adventurous|challenging|tough|hard)\b/.test(t)) found.pace = 'challenging';
  // Ignore "from <city>" so a starting city isn't mistaken for a destination.
  const withoutOrigin = t.replace(/\bfrom\s+[a-z]+/g, ' ');
  const mentioned = DESTINATIONS.filter((d) => {
    const names = [d.name, d.id.replace(/-/g, ' '), d.name.split(' ')[0]].map((n) => n.toLowerCase());
    return names.some((n) => n.length > 3 && withoutOrigin.includes(n));
  }).map((d) => d.id);
  if (mentioned.length) found.mentioned = mentioned;
  return found;
}

export function buildItinerary(destIds, totalDays, fromCityId) {
  const from = CITIES.find((c) => c.id === fromCityId);
  const days = [];
  const dests = destIds.map(getDestination).filter(Boolean);
  if (!dests.length) return days;
  const farNorth = from && dests.some((d) => d.region === 'gilgit-baltistan' && haversineKm(from, d.coords) > 250);
  let remaining = totalDays;
  if (farNorth && totalDays >= 4) { days.push({ title: `Travel north from ${from.name}`, destinationId: null, detail: 'A long road day or a weather-dependent flight. Break the drive overnight if you can.' }); remaining -= 1; }
  const returnDay = farNorth && totalDays >= 5;
  if (returnDay) remaining -= 1;
  const share = Math.max(1, Math.floor(remaining / dests.length));
  dests.forEach((d, i) => {
    const n = i === dests.length - 1 ? remaining - share * (dests.length - 1) : share;
    for (let k = 0; k < Math.max(1, n); k++) {
      const highlight = d.highlights[k % d.highlights.length];
      days.push({ title: `${d.name}: ${highlight}`, destinationId: d.id, detail: k === 0 ? d.tagline : `Continue exploring — ${d.highlights[(k + 1) % d.highlights.length]}.` });
    }
  });
  if (returnDay) days.push({ title: `Return to ${from.name}`, destinationId: null, detail: 'Leave early and keep a buffer in case of road or flight delays.' });
  return days.slice(0, Math.max(totalDays, 1));
}

export function generateConciergeResponse(message, prevPrefs = {}) {
  const parsed = parseConciergeMessage(message);
  // A message with two or more fresh constraints and no named place is a new brief:
  // forget previously named places and interests instead of carrying them over.
  const freshConstraints = ['days', 'budgetPkr', 'season', 'from', 'group'].filter((k) => parsed[k] != null).length;
  const isNewBrief = freshConstraints >= 2 && !parsed.mentioned;
  const base = isNewBrief ? { ...prevPrefs, mentioned: undefined, interests: [] } : prevPrefs;
  const prefs = { ...base, ...parsed, interests: [...new Set([...(base.interests || []), ...(parsed.interests || [])])] };
  const lower = message.toLowerCase();

  // 1. Live / current questions: never invent an answer.
  if (LIVE_PATTERNS.test(message)) {
    const d = parsed.mentioned?.[0] && getDestination(parsed.mentioned[0]);
    return {
      prefs,
      reply: {
        kind: 'live',
        text: `I can’t check live conditions such as weather, road status, flights or availability. ${d ? `For ${d.name}, the usual best time is: ${d.bestMonths}. ` : ''}Please confirm current conditions with local authorities or the tour operator close to your dates.`,
        destinations: d ? [d.id] : [],
        tips: d ? d.prep.slice(0, 2) : [],
        followUps: ['What’s the best season for Hunza?', 'Plan 4 days in Northern Pakistan'],
      },
    };
  }

  // 2. Comparison requests: "compare Hunza and Skardu".
  if (/\b(compare|vs|versus|or)\b/.test(lower) && (parsed.mentioned || []).length >= 2) {
    const [a, b] = parsed.mentioned.slice(0, 2).map(getDestination);
    // A comparison is a one-off question; it shouldn't pin these places into later plans.
    const comparePrefs = { ...prevPrefs, ...parsed, mentioned: prevPrefs.mentioned, interests: prefs.interests };
    const pa = lowestPrice(a.id);
    const pb = lowestPrice(b.id);
    return {
      prefs: comparePrefs,
      reply: {
        kind: 'compare',
        text: `${a.name} and ${b.name} side by side:`,
        comparison: [
          { label: 'Region', a: regionName(a.region), b: regionName(b.region) },
          { label: 'Best time', a: a.bestMonths.split(';')[0], b: b.bestMonths.split(';')[0] },
          { label: 'Suggested stay', a: durationLabel(a.durationDays), b: durationLabel(b.durationDays) },
          { label: 'Effort', a: labelOf(DIFFICULTIES, a.difficulty), b: labelOf(DIFFICULTIES, b.difficulty) },
          { label: 'Sourced tours from', a: pa ? formatPkr(pa) : 'No sourced rate', b: pb ? formatPkr(pb) : 'No sourced rate' },
        ],
        destinations: [a.id, b.id],
        tips: [`${a.name}: ${a.tagline}`, `${b.name}: ${b.tagline}`],
        followUps: [`Plan ${a.durationDays[1]} days in ${a.name}`, `Plan ${b.durationDays[1]} days in ${b.name}`],
      },
    };
  }

  // 3. Not enough to go on yet: ask for the most useful missing constraint.
  const hasSignal = prefs.days || prefs.interests.length || prefs.mentioned?.length || prefs.budgetPkr || prefs.season;
  if (!hasSignal) {
    return {
      prefs,
      reply: {
        kind: 'ask',
        text: 'Happy to help plan. To shape suggestions, tell me roughly how many days you have, when you’re going, where you’ll start from, and what you enjoy — mountains, history, food, quiet valleys?',
        followUps: ['5 days in spring from Lahore', 'A weekend from Islamabad', 'I love culture and food', 'Family trip under PKR 40,000'],
      },
    };
  }

  // Recommend: rank destinations based on preferences and trip parameters
  const days = prefs.days || 5;
  const ranked = rankDestinations({
    vibe: prefs.interests.includes('mountains') ? 'mountains' : prefs.interests.includes('heritage') ? 'history' : prefs.interests.includes('food') ? 'food' : undefined,
    interests: prefs.interests,
    days,
    season: prefs.season || 'any',
    from: prefs.from,
    group: prefs.group,
    effort: prefs.pace,
    budgetPkr: prefs.budgetPkr,
  });
  let ids = prefs.mentioned?.length
    ? [...prefs.mentioned, ...ranked.map((r) => r.destination.id)]
    : ranked.map((r) => r.destination.id);
  if (prefs.budgetPkr) {
    const within = ids.filter((id) => { const p = lowestPrice(id); return p == null || p <= prefs.budgetPkr; });
    if (within.length) ids = within;
  }
  ids = [...new Set(ids)].slice(0, 3);
  let primary = ids.slice(0, days >= 8 ? 2 : 1);
  if (!primary.length) {
    const affordablePackages = TOUR_PACKAGES.filter((p) => p.pricePkr && p.pricePkr <= (prefs.budgetPkr || 45000));
    if (affordablePackages.length) {
      const suggestedDests = [...new Set(affordablePackages.flatMap((p) => p.destinations))].slice(0, 3);
      if (suggestedDests.length) {
        ids = suggestedDests;
        primary = suggestedDests.slice(0, days >= 8 ? 2 : 1);
      }
    }
    if (!primary.length) {
      const fallbackDests = DESTINATIONS.filter((d) => (prefs.group && d.companions.includes(prefs.group)) || d.budget === 'budget').map((d) => d.id).slice(0, 3);
      if (fallbackDests.length) {
        ids = fallbackDests;
        primary = fallbackDests.slice(0, days >= 8 ? 2 : 1);
      }
    }
  }
  if (!primary.length) {
    return {
      prefs,
      reply: {
        kind: 'none',
        text: 'I couldn’t find an exact match for that combination. Try browsing our recommended packages or relaxing constraints.',
        followUps: ['Show packages under PKR 40,000', 'Show me winter trips', 'What can I do in 3 days?', 'Start over'],
      },
    };
  }
  const itinerary = buildItinerary(primary, days, prefs.from);
  const pkgs = primary.flatMap((id) => packagesFor(id)).filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i);
  const fromName = CITIES.find((c) => c.id === prefs.from)?.name;
  const reasonsById = Object.fromEntries(ranked.map((r) => [r.destination.id, r.reasons]));
  const summaryBits = [`${days} day${days > 1 ? 's' : ''}`, prefs.season && `in ${prefs.season}`, fromName && `from ${fromName}`, prefs.group && `for ${prefs.group === 'solo' ? 'a solo traveller' : prefs.group === 'family' ? 'a family' : prefs.group === 'couple' ? 'a couple' : 'friends'}`].filter(Boolean).join(' ');
  return {
    prefs,
    reply: {
      kind: 'plan',
      text: `Here’s a plan for ${summaryBits}, centred on ${primary.map((id) => getDestination(id).name).join(' and ')}.`,
      destinations: ids,
      reasons: reasonsById,
      itinerary,
      costs: {
        packages: pkgs.map((p) => ({ id: p.id, title: p.title, price: p.pricePkr, basis: p.priceBasis, operator: p.operatorName, duration: p.durationLabel })),
        budgetPkr: prefs.budgetPkr || null,
        note: pkgs.length
          ? 'These are operators’ published starting rates, not quotes. Hotels, transport and food on a self-planned trip vary — add your own estimates in the trip planner.'
          : 'There’s no sourced package rate for this plan yet. Add your own cost estimates in the trip planner.',
      },
      tips: primary.flatMap((id) => getDestination(id).prep.slice(0, 2)),
      followUps: ['Make it more relaxed', 'Add a cultural stop', ids[1] ? `Compare ${getDestination(ids[0]).name} and ${getDestination(ids[1]).name}` : 'Show me winter trips', 'Start over'],
    },
  };
}
