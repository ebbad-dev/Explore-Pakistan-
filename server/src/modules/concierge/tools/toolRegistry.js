import { z } from 'zod';
import { searchDestinations, getDestinationDetails, DESTINATION_REGION_IDS } from './destinationTools.js';
import { searchPackages, getPackageDetails } from './packageTools.js';
import { calculateTripBudget } from './budgetTool.js';
import { buildItinerary } from './itineraryTool.js';

const SLUG_PATTERN = /^[a-z0-9-]{1,200}$/;
const slugSchema = () => z.string().trim().regex(SLUG_PATTERN, 'Must be a lowercase slug.');

// Every tool's real safety boundary is this Zod schema, applied to the
// model's parsed arguments before its handler ever runs — the JSON Schema
// in TOOL_DEFINITIONS below is only a *hint* shown to the model, never
// itself a validation step. A client/model cannot widen what a handler
// accepts by describing a different shape than this.
const TOOL_SCHEMAS = {
  search_destinations: z.object({
    query: z.string().trim().max(200).optional(),
    region: z.enum(DESTINATION_REGION_IDS).optional(),
    limit: z.coerce.number().int().min(1).max(10).optional().default(5),
  }).strict(),

  get_destination_details: z.object({
    slug: slugSchema(),
  }).strict(),

  search_packages: z.object({
    query: z.string().trim().max(200).optional(),
    destinationSlug: slugSchema().optional(),
    limit: z.coerce.number().int().min(1).max(10).optional().default(5),
  }).strict(),

  get_package_details: z.object({
    slug: slugSchema(),
  }).strict(),

  calculate_trip_budget: z.object({
    travellers: z.coerce.number().int().min(1).max(50),
    days: z.coerce.number().int().min(1).max(60),
    nights: z.coerce.number().int().min(0).max(60).optional(),
    rooms: z.coerce.number().int().min(0).max(50).optional(),
    roomRate: z.coerce.number().min(0).max(10_000_000).optional(),
    foodPerPersonPerDay: z.coerce.number().min(0).max(1_000_000).optional(),
    transport: z.coerce.number().min(0).max(100_000_000).optional(),
    activities: z.coerce.number().min(0).max(100_000_000).optional(),
    packagesTotal: z.coerce.number().min(0).max(1_000_000_000).optional(),
    other: z.coerce.number().min(0).max(100_000_000).optional(),
    contingencyPct: z.coerce.number().min(0).max(100).optional(),
  }).strict(),

  build_itinerary: z.object({
    destinationSlugs: z.array(slugSchema()).min(1).max(5),
    days: z.coerce.number().int().min(1).max(21),
    origin: z.string().trim().max(100).optional(),
    travelerCount: z.coerce.number().int().min(1).max(50).optional(),
    budgetAmount: z.coerce.number().min(0).max(10_000_000).optional(),
    interests: z.array(z.string().trim().max(50)).max(10).optional(),
    excludeActivities: z.array(z.string().trim().max(50)).max(10).optional(),
  }).strict(),
};

// The explicit, fixed dispatch table (brief §6's mandatory "Map with
// fixed handlers", never resolving a model-generated string against
// object properties or imports). Every entry here is a function this
// file imported by name at module-load time — there is no code path by
// which a tool name reaching this map could execute anything other than
// one of these five already-written, already-reviewed functions.
const TOOL_HANDLERS = new Map([
  ['search_destinations', searchDestinations],
  ['get_destination_details', getDestinationDetails],
  ['search_packages', searchPackages],
  ['get_package_details', getPackageDetails],
  ['calculate_trip_budget', calculateTripBudget],
  ['build_itinerary', buildItinerary],
]);

// Sent to Groq as the `tools` request parameter — a hint for the model,
// never itself a validation mechanism (see TOOL_SCHEMAS above).
export const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'search_destinations',
      description: 'Search Explore Pakistan\'s published destinations by free-text query and/or region. Returns only real, currently published destinations.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Free-text search, e.g. "mountains and peaceful scenery".' },
          region: { type: 'string', enum: DESTINATION_REGION_IDS, description: 'Restrict to one Pakistani region.' },
          limit: { type: 'integer', minimum: 1, maximum: 10, description: 'Maximum results to return (default 5).' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_destination_details',
      description: 'Get full verified details for one published Explore Pakistan destination by its slug.',
      parameters: {
        type: 'object',
        properties: { slug: { type: 'string', description: 'The destination\'s slug, e.g. "hunza-valley".' } },
        required: ['slug'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_packages',
      description: 'Search Explore Pakistan\'s published tour packages by free-text title query and/or destination slug. Returns only real, currently published packages with their actual stored prices. Booking through Explore Pakistan is always inquiry-only, never an instant reservation.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Free-text search against the package title.' },
          destinationSlug: { type: 'string', description: 'Restrict to packages covering this destination slug.' },
          limit: { type: 'integer', minimum: 1, maximum: 10, description: 'Maximum results to return (default 5).' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_package_details',
      description: 'Get full verified details for one published tour package by its slug, including its actual price, price basis, and qualifier.',
      parameters: {
        type: 'object',
        properties: { slug: { type: 'string', description: 'The package\'s slug.' } },
        required: ['slug'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculate_trip_budget',
      description: 'Calculate a deterministic arithmetic budget estimate from the cost figures provided (e.g. a package\'s real price). Never provide figures you have not verified; omit a category you have no real figure for rather than guessing.',
      parameters: {
        type: 'object',
        properties: {
          travellers: { type: 'integer', minimum: 1, maximum: 50 },
          days: { type: 'integer', minimum: 1, maximum: 60 },
          nights: { type: 'integer', minimum: 0, maximum: 60 },
          rooms: { type: 'integer', minimum: 0, maximum: 50 },
          roomRate: { type: 'number', minimum: 0, description: 'PKR per room per night.' },
          foodPerPersonPerDay: { type: 'number', minimum: 0, description: 'PKR per person per day.' },
          transport: { type: 'number', minimum: 0, description: 'PKR, total for the trip.' },
          activities: { type: 'number', minimum: 0, description: 'PKR, total for the trip.' },
          packagesTotal: { type: 'number', minimum: 0, description: 'PKR, sum of real package prices already retrieved via search_packages/get_package_details.' },
          other: { type: 'number', minimum: 0 },
          contingencyPct: { type: 'number', minimum: 0, maximum: 100, description: 'Contingency percentage, default 10.' },
        },
        required: ['travellers', 'days'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'build_itinerary',
      description: 'Build a proposed, unsaved, structured day-by-day itinerary across 1-5 real, published destination slugs (use search_destinations/get_destination_details first to find valid slugs). Returns a validated itinerary object attached separately to the response — never save a trip, and never invent your own itinerary JSON in your reply.',
      parameters: {
        type: 'object',
        properties: {
          destinationSlugs: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 5 },
          days: { type: 'integer', minimum: 1, maximum: 21 },
          origin: { type: 'string', description: 'The traveler\'s stated starting city, if known, e.g. "Islamabad". Only a small set of major cities have verified coordinates; others are noted as unverified.' },
          travelerCount: { type: 'integer', minimum: 1, maximum: 50, description: 'Number of travelers, if stated (default 2).' },
          budgetAmount: { type: 'number', minimum: 0, description: 'The traveler\'s stated target budget in PKR, if mentioned. Carried through as an unverified figure, not a calculated total.' },
          interests: { type: 'array', items: { type: 'string' }, maxItems: 10, description: 'Stated activity/interest preferences, used best-effort to prioritize matching highlights.' },
          excludeActivities: { type: 'array', items: { type: 'string' }, maxItems: 10, description: 'Activities or highlight terms the traveler wants to avoid.' },
        },
        required: ['destinationSlugs', 'days'],
        additionalProperties: false,
      },
    },
  },
];

export function isRegisteredTool(name) {
  return TOOL_HANDLERS.has(name);
}

// Bounds how much of a tool's own result is ever fed back into the
// model's context — a large destination/package list could otherwise
// consume an unbounded share of the request's token budget.
const MAX_RESULT_JSON_CHARS = 4000;

// An oversized result from search_destinations/search_packages (the only
// handlers that return a `{items: [...]}` list — see TOOL_HANDLERS above)
// is shrunk by dropping trailing items, never by discarding the whole
// result. This matters because the items that remain keep every field
// the model needs to answer correctly (slug, publication-derived identity,
// price basis/qualifier, etc. — see destinationTools.js/packageTools.js's
// own field allowlists) — losing a few results to a shorter list is safe;
// silently losing e.g. a package's price qualifier is not (brief §5's
// explicit "never remove important information" list). A non-list result
// (get_*_details, calculate_trip_budget, build_itinerary) has no array to
// shrink, so it falls back to the generic truncated marker — in practice
// those are already small, fixed-shape objects, never observed to hit
// this limit.
function boundResultJson(value) {
  const json = JSON.stringify(value);
  if (json.length <= MAX_RESULT_JSON_CHARS) return json;

  if (Array.isArray(value?.items) && value.items.length > 1) {
    const items = [...value.items];
    while (items.length > 1) {
      items.pop();
      const candidate = JSON.stringify({ ...value, items, truncated: true });
      if (candidate.length <= MAX_RESULT_JSON_CHARS) return candidate;
    }
  }

  return JSON.stringify({ truncated: true, note: 'Result was too large and has been truncated.' });
}

// The single entry point the orchestrator calls — every other module in
// this folder is reached only through here, never directly from
// concierge.service.js. Never throws: every failure mode (unknown tool,
// unparsable arguments, schema rejection, handler exception) resolves to a
// `{ ok: false, ... }` result the orchestrator can safely hand back to the
// model as a tool outcome, never a crash and never a fabricated success.
export async function executeTool(name, rawArgumentsJson) {
  if (!isRegisteredTool(name)) {
    return { ok: false, error: 'unknown_tool', resultJson: boundResultJson({ error: 'This tool does not exist.' }) };
  }

  let parsedArgs;
  try {
    parsedArgs = rawArgumentsJson ? JSON.parse(rawArgumentsJson) : {};
  } catch {
    return { ok: false, error: 'invalid_arguments_json', resultJson: boundResultJson({ error: 'Arguments were not valid JSON.' }) };
  }
  if (typeof parsedArgs !== 'object' || parsedArgs === null || Array.isArray(parsedArgs)) {
    return { ok: false, error: 'invalid_arguments', resultJson: boundResultJson({ error: 'Arguments must be a JSON object.' }) };
  }

  const schema = TOOL_SCHEMAS[name];
  const parsed = schema.safeParse(parsedArgs);
  if (!parsed.success) {
    return { ok: false, error: 'invalid_arguments', resultJson: boundResultJson({ error: 'Arguments did not match the required schema.' }) };
  }

  const handler = TOOL_HANDLERS.get(name);
  try {
    const result = await handler(parsed.data);
    return { ok: true, resultJson: boundResultJson(result) };
  } catch (err) {
    console.error('[concierge] tool execution failed', { tool: name, message: err?.message });
    return { ok: false, error: 'execution_failed', resultJson: boundResultJson({ error: 'This information could not be retrieved right now.' }) };
  }
}
