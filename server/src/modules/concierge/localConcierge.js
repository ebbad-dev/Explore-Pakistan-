import { Destination } from '../destinations/destination.model.js';
import { searchPackages } from './tools/packageTools.js';
import { buildItinerary } from './tools/itineraryTool.js';
import { TRAVEL_CITIES } from './tools/travelCities.js';

// The concierge's last line: when no LLM can answer, a rule-based reader of the message answers from the published catalogue.

// Extra names people use for a destination, keyed by slug; the destination's own name and slug always count too.
const ALIASES = {
  hunza: ['karimabad', 'attabad', 'passu', 'gulmit', 'altit', 'baltit'],
  skardu: ['shigar', 'shangrila', 'khaplu', 'satpara'],
  deosai: ['deosai'],
  'fairy-meadows': ['nanga parbat', 'raikot'],
  'naran-kaghan': ['naran', 'kaghan', 'saif ul malook', 'saiful muluk', 'saif-ul-malook', 'babusar', 'lulusar'],
  'swat-kalam': ['swat', 'kalam', 'malam jabba', 'mahodand', 'mingora'],
  kumrat: ['kumrat', 'dir'],
  kalash: ['kalash', 'chitral', 'bumburet', 'rumbur'],
  neelum: ['neelum', 'kashmir', 'keran', 'arang kel', 'sharda', 'muzaffarabad'],
  lahore: ['badshahi', 'walled city', 'shalimar'],
  'murree-galiyat': ['murree', 'galiyat', 'nathia gali', 'nathiagali', 'ayubia', 'patriata'],
  islamabad: ['margalla', 'faisal mosque', 'pindi', 'rawalpindi'],
  'mohenjo-daro': ['mohenjo', 'mohenjodaro', 'moenjodaro', 'moen jo daro', 'larkana', 'indus valley'],
  'makli-thatta': ['makli', 'thatta', 'shah jahan mosque'],
  hingol: ['hingol', 'kund malir', 'princess of hope', 'makran', 'gwadar', 'ormara'],
  'derawar-cholistan': ['derawar', 'cholistan', 'bahawalpur'],
};

const INTERESTS = {
  mountains: ['mountain', 'mountains', 'peak', 'peaks', 'pahar', 'pahad', 'snow', 'barf', 'glacier', 'k2'],
  lakes: ['lake', 'lakes', 'jheel'],
  valleys: ['valley', 'valleys', 'wadi'],
  heritage: ['heritage', 'history', 'historic', 'historical', 'fort', 'qila', 'ruins', 'mosque', 'masjid', 'tomb', 'ancient', 'archaeology'],
  culture: ['culture', 'cultural', 'festival', 'tradition', 'traditions'],
  food: ['food', 'foodie', 'khana', 'cuisine', 'biryani', 'eat', 'street food'],
  city: ['city', 'cities', 'shehar', 'shahar', 'urban'],
  trekking: ['trek', 'trekking', 'hike', 'hiking', 'camping', 'adventure'],
  desert: ['desert', 'sand', 'dunes', 'registan', 'rohi'],
  coast: ['beach', 'beaches', 'coast', 'sea', 'samandar', 'ocean'],
  wildlife: ['wildlife', 'bear', 'bears', 'animals', 'birds'],
  'road-trip': ['road trip', 'roadtrip', 'drive', 'driving'],
};

const REGION_WORDS = {
  'gilgit-baltistan': ['gilgit', 'baltistan', 'northern areas', 'north'],
  'khyber-pakhtunkhwa': ['kpk', 'khyber', 'pakhtunkhwa'],
  punjab: ['punjab'],
  sindh: ['sindh'],
  balochistan: ['balochistan', 'baluchistan', 'quetta'],
  ajk: ['ajk', 'azad kashmir'],
};

const SEASON_WORDS = {
  spring: ['spring', 'march', 'april', 'bahar'],
  summer: ['summer', 'june', 'july', 'august', 'garmi', 'garmiyon'],
  autumn: ['autumn', 'fall', 'september', 'october', 'november'],
  winter: ['winter', 'december', 'january', 'february', 'sardi', 'sardiyon'],
};

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (text, word) => new RegExp(`(^|[^a-z])${escape(word)}([^a-z]|$)`).test(text);
const pkr = (n) => `PKR ${Math.round(n).toLocaleString('en-PK')}`;
const listNames = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

export function readDays(text) {
  const nights = text.match(/(\d{1,2})\s*(?:nights?|raat|raatein|raaton)\b/);
  if (nights) return Number(nights[1]) + 1;
  const days = text.match(/(\d{1,2})\s*(?:-|to)?\s*(?:days?|din|dinon|day trip)\b/);
  if (days) return Number(days[1]);
  const weeks = text.match(/(\d)\s*(?:weeks?|hafte|haftay)\b/);
  if (weeks) return Number(weeks[1]) * 7;
  if (/\b(a|one|ek)\s+(week|hafta|hafte)\b|\bweek long\b/.test(text)) return 7;
  if (/\bweekend\b/.test(text)) return 2;
  if (/\bday trip\b/.test(text)) return 1;
  return null;
}

export function readTravellers(text) {
  const n = text.match(/(\d{1,2})\s*(?:people|persons?|pax|travell?ers?|adults?|friends|log|afraad|members|of us)\b/);
  if (n) return Number(n[1]);
  if (/\b(couple|honeymoon|my wife|my husband|two of us|hum dono|miyan biwi)\b/.test(text)) return 2;
  if (/\b(solo|alone|akela|akeli|by myself)\b/.test(text)) return 1;
  return null;
}

export function readBudget(text) {
  const unit = { k: 1e3, thousand: 1e3, hazar: 1e3, hazaar: 1e3, lakh: 1e5, lac: 1e5, lakhs: 1e5, lacs: 1e5 };
  const m = text.match(/(?:rs\.?|pkr|rupees?)\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|hazaa?r|lakhs?|lacs?)?\b/)
    || text.match(/([\d,]+(?:\.\d+)?)\s*(k|thousand|hazaa?r|lakhs?|lacs?)\b/)
    || text.match(/([\d,]{4,})\s*(?:rs\.?|pkr|rupees?)\b/)
    || text.match(/budget\s*(?:of|is|hai|:)?\s*([\d,]{4,})/);
  if (!m) return null;
  const amount = Number(m[1].replace(/,/g, '')) * (unit[m[2]] || 1);
  return Number.isFinite(amount) && amount >= 1000 ? Math.round(amount) : null;
}

function readOrigin(text) {
  const city = TRAVEL_CITIES.find((c) => new RegExp(`\\bfrom ${c.id}\\b|\\b${c.id} (se|say)\\b`).test(text));
  return city ? city.name : null;
}

function readIntent(text, days) {
  if (/\b(package|packages|tours|tour operator|deal|deals|price|prices|cost|costs|kitna|kitne|kitni|rate|rates|book|booking|operator)\b/.test(text)) return 'packages';
  if (!days && /\b(best time|when|season|weather|mausam|kab)\b/.test(text)) return 'season';
  if (days || /\b(plan|itinerary|trip|tour|schedule|visit|jana|jaana|travel|route|banayein|bana do|banao)\b/.test(text)) return 'itinerary';
  return 'info';
}

// The starting city is not a place to visit: "from Lahore to Hunza" plans Hunza only.
const ORIGIN_CITIES = [...TRAVEL_CITIES.map((c) => c.id), 'rawalpindi', 'pindi'].join('|');
const ORIGIN_PHRASE = new RegExp(`\\bfrom (?:${ORIGIN_CITIES})\\b|\\b(?:${ORIGIN_CITIES}) (?:se|say)\\b`, 'g');

function matchDestinations(text, catalogue) {
  const hits = [];
  for (const d of catalogue) {
    const names = [d.name.toLowerCase(), d.slug.replace(/-/g, ' '), ...d.name.toLowerCase().split(/\s*(?:&|and)\s*/), ...(ALIASES[d.slug] || [])];
    const at = names.filter((n) => n.length > 2).map((n) => (hasWord(text, n) ? text.indexOf(n) : -1)).filter((i) => i >= 0);
    if (at.length) hits.push({ d, at: Math.min(...at) });
  }
  // In the order the traveller named them.
  return hits.sort((a, b) => a.at - b.at).map((h) => h.d);
}

const pickWords = (text, table) => Object.keys(table).filter((key) => table[key].some((w) => hasWord(text, w)));

function suggest(catalogue, { interests, regions, seasons, days }) {
  const score = (d) => interests.filter((i) => d.categories?.includes(i)).length * 3
    + (regions.includes(d.region) ? 2 : 0)
    + seasons.filter((s) => d.bestSeasons?.includes(s)).length
    + (days && d.estimatedDuration?.minDays <= days ? 1 : 0);
  return [...catalogue].map((d) => ({ d, s: score(d) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.d);
}

function describe(d) {
  const span = d.estimatedDuration ? `${d.estimatedDuration.minDays}${d.estimatedDuration.maxDays > d.estimatedDuration.minDays ? `–${d.estimatedDuration.maxDays}` : ''} days` : null;
  const parts = [`**${d.name}**${d.tagline ? `: ${d.tagline}` : ''}`];
  if (d.highlights?.length) parts.push(`Highlights: ${d.highlights.slice(0, 3).join('; ')}.`);
  const facts = [span && `Plan on ${span}`, d.bestMonthsNote && `best months ${d.bestMonthsNote}`, d.difficulty && `${d.difficulty} going`].filter(Boolean);
  if (facts.length) parts.push(`${facts.join(', ')}.`.replace(/^./, (c) => c.toUpperCase()));
  return parts.join('\n');
}

function packageLine(p) {
  const basis = { 'per-person': ' per person', 'per-couple': ' per couple', 'per-vehicle': ' per vehicle', 'per-group': ' per group' }[p.priceBasis] || '';
  const price = p.priceAmount ? `${p.priceQualifier === 'starting-from' ? 'from ' : ''}${pkr(p.priceAmount)}${basis}` : 'price on request';
  return `- **${p.title}**: ${price}${p.durationLabel ? ` · ${p.durationLabel}` : ''}`;
}

async function packagesFor(destinations) {
  const lists = await Promise.all(destinations.slice(0, 2).map((d) => searchPackages({ destinationSlug: d.slug, limit: 3 })));
  const seen = new Set();
  return lists.flatMap((l) => l.items).filter((p) => !seen.has(p.slug) && seen.add(p.slug));
}

export async function localConciergeReply({ message }) {
  const text = String(message || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const catalogue = await Destination.find({ isPublished: true })
    .select('slug name region tagline highlights categories bestSeasons bestMonthsNote estimatedDuration difficulty')
    .sort({ name: 1 })
    .lean();
  if (!catalogue.length) {
    return { text: 'The catalogue is being updated right now, so I have no destinations to suggest yet. Please browse **Explore** again in a little while.' };
  }

  const named = matchDestinations(text.replace(ORIGIN_PHRASE, ' '), catalogue);
  const days = readDays(text);
  const travellers = readTravellers(text);
  const budget = readBudget(text);
  const origin = readOrigin(text);
  const interests = pickWords(text, INTERESTS);
  const regions = pickWords(text, REGION_WORDS);
  const seasons = pickWords(text, SEASON_WORDS);
  const intent = readIntent(text, days);

  // Nothing to go on: a short welcome with real starting points.
  if (!named.length && !interests.length && !regions.length && !seasons.length && !days) {
    const picks = ['hunza', 'skardu', 'lahore', 'fairy-meadows'].map((s) => catalogue.find((d) => d.slug === s)).filter(Boolean);
    const shown = picks.length ? picks : catalogue.slice(0, 4);
    return {
      text: [
        'Here is a quick answer from our catalogue. Tell me a place, how many days and who is travelling, and I will sketch a plan.',
        shown.map((d) => `- **${d.name}**${d.tagline ? `: ${d.tagline}` : ''}`).join('\n'),
        'Try: “5 days in Hunza for a couple from Islamabad” or “Skardu ke liye 4 din ka plan”.',
      ].join('\n\n'),
    };
  }

  const chosen = named.length ? named : suggest(catalogue, { interests, regions, seasons, days }).slice(0, days && days >= 6 ? 2 : 1);
  if (!chosen.length) {
    return { text: 'I could not match that to a place in our catalogue. Name a destination such as Hunza, Skardu, Swat or Lahore, or tell me what you enjoy (mountains, lakes, heritage, food, desert) and I will suggest one.' };
  }

  const blocks = [];
  if (!named.length) blocks.push(`From what you described, ${listNames(chosen.map((d) => `**${d.name}**`))} fits best in our catalogue.`);

  if (intent === 'season') {
    blocks.push(chosen.map((d) => `**${d.name}**: ${d.bestMonthsNote || (d.bestSeasons?.length ? `best in ${listNames(d.bestSeasons)}` : 'open most of the year')}.`).join('\n'));
    blocks.push('These come from our published listings, not a live weather or road report. Check conditions close to your dates.');
    return { text: blocks.join('\n\n') };
  }

  if (intent === 'packages') {
    const packages = await packagesFor(chosen);
    blocks.push(packages.length
      ? `Sourced tour rates for ${listNames(chosen.slice(0, 2).map((d) => d.name))}:\n${packages.slice(0, 5).map(packageLine).join('\n')}`
      : `There is no sourced tour rate for ${listNames(chosen.slice(0, 2).map((d) => d.name))} yet. Open **Packages** to see what operators publish, or ask me for a day-by-day plan instead.`);
    if (packages.length) blocks.push('Rates are the operators’ published starting prices; confirm dates and inclusions with them before you pay.');
    return { text: blocks.join('\n\n') };
  }

  if (intent === 'itinerary') {
    const span = days || Math.min(21, chosen.reduce((sum, d) => sum + (d.estimatedDuration?.minDays || 2), 0));
    const plan = await buildItinerary({
      destinationSlugs: chosen.slice(0, 5).map((d) => d.slug),
      days: Math.max(1, Math.min(21, span)),
      origin: origin || undefined,
      travelerCount: travellers || undefined,
      budgetAmount: budget || undefined,
      interests: interests,
      excludeActivities: [],
    });
    if (plan.built) {
      const who = travellers ? ` for ${travellers === 1 ? 'one traveller' : `${travellers} travellers`}` : '';
      blocks.push(`Here is a ${plan.itinerary.durationDays}-day outline${who}${origin ? ` from ${origin}` : ''}, built from our published listings. You can save it as a trip or tweak it in the planner.`);
      if (!days) blocks.push(`I assumed ${plan.itinerary.durationDays} days from the usual length of a visit; tell me if you have more or less time.`);
      if (budget) blocks.push(`Your target budget is ${pkr(budget)}. Ask for packages to compare it with real operator rates.`);
      return { text: blocks.join('\n\n'), itinerary: plan.itinerary };
    }
  }

  blocks.push(chosen.slice(0, 3).map(describe).join('\n\n'));
  blocks.push('Ask for a day-by-day plan or for tour packages and I will put one together.');
  return { text: blocks.join('\n\n') };
}
