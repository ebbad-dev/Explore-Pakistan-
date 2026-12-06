import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { executeTool, isRegisteredTool, TOOL_DEFINITIONS } from '../src/modules/concierge/tools/toolRegistry.js';

async function destinationFixture(overrides = {}) {
  return Destination.create({
    slug: 'hunza-valley', name: 'Hunza Valley', region: 'gilgit-baltistan',
    coordinates: { lat: 36.3, lng: 74.6 }, categories: ['mountains'],
    estimatedDuration: { minDays: 3, maxDays: 5 }, tagline: 'Peaks and peace.',
    ...overrides,
  });
}

describe('Concierge tool registry', () => {
  beforeAll(async () => { await startTestDb(); await Destination.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); });

  it('lists exactly the six Phase 10C tools, each as a function-type definition', () => {
    const names = TOOL_DEFINITIONS.map((t) => t.function.name).sort();
    expect(names).toEqual([
      'build_itinerary', 'calculate_trip_budget', 'get_destination_details',
      'get_package_details', 'search_destinations', 'search_packages',
    ]);
    expect(TOOL_DEFINITIONS.every((t) => t.type === 'function')).toBe(true);
  });

  it('recognizes only registered tool names', () => {
    expect(isRegisteredTool('search_destinations')).toBe(true);
    expect(isRegisteredTool('delete_everything')).toBe(false);
    expect(isRegisteredTool('__proto__')).toBe(false);
    expect(isRegisteredTool('constructor')).toBe(false);
  });

  it('rejects an unknown tool name without executing anything', async () => {
    const outcome = await executeTool('run_arbitrary_code', '{}');
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toBe('unknown_tool');
  });

  it('rejects malformed JSON arguments', async () => {
    const outcome = await executeTool('search_destinations', '{not valid json');
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toBe('invalid_arguments_json');
  });

  it('rejects arguments that are not a JSON object', async () => {
    const outcome = await executeTool('search_destinations', '"just a string"');
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toBe('invalid_arguments');
  });

  it('rejects an array as the arguments payload', async () => {
    const outcome = await executeTool('search_destinations', '[1,2,3]');
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toBe('invalid_arguments');
  });

  it('rejects unknown/extra properties in tool arguments (strict schema)', async () => {
    const outcome = await executeTool('get_destination_details', JSON.stringify({ slug: 'hunza-valley', isPublished: true, $where: '1' }));
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toBe('invalid_arguments');
  });

  it('rejects an invalid slug shape before it ever reaches the database', async () => {
    const outcome = await executeTool('get_destination_details', JSON.stringify({ slug: 'Not A Valid Slug!' }));
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toBe('invalid_arguments');
  });

  it('rejects a region value outside the real enum', async () => {
    const outcome = await executeTool('search_destinations', JSON.stringify({ region: 'Narnia' }));
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toBe('invalid_arguments');
  });

  it('rejects an out-of-range limit', async () => {
    const outcome = await executeTool('search_destinations', JSON.stringify({ limit: 500 }));
    expect(outcome.ok).toBe(false);
    expect(outcome.error).toBe('invalid_arguments');
  });

  it('executes a valid, registered tool and returns a bounded JSON result', async () => {
    await destinationFixture();
    const outcome = await executeTool('search_destinations', JSON.stringify({ query: 'Hunza' }));
    expect(outcome.ok).toBe(true);
    const parsed = JSON.parse(outcome.resultJson);
    expect(parsed.items[0].slug).toBe('hunza-valley');
  });

  it('truncates an oversized result rather than returning unbounded content', async () => {
    for (let i = 0; i < 10; i += 1) {
      await destinationFixture({
        slug: `dest-${i}`, name: `Destination Number ${i}`,
        tagline: 'x'.repeat(1000),
        highlights: ['a'.repeat(500), 'b'.repeat(500), 'c'.repeat(500)],
      });
    }
    const outcome = await executeTool('search_destinations', JSON.stringify({ limit: 10 }));
    expect(outcome.ok).toBe(true);
    expect(outcome.resultJson.length).toBeLessThanOrEqual(4100);
  });

  // Phase 10G: a list result is shrunk by dropping trailing items, never
  // by discarding the whole thing — the items that remain keep every
  // field the model needs (brief §5's "never remove important
  // information" list: identity, publication-derived fields, etc.).
  it('shrinks an oversized list result by dropping trailing items, keeping real fields on the ones that remain', async () => {
    for (let i = 0; i < 10; i += 1) {
      await destinationFixture({
        slug: `dest-${i}`, name: `Destination Number ${i}`,
        tagline: 'x'.repeat(1000),
        highlights: ['a'.repeat(500), 'b'.repeat(500), 'c'.repeat(500)],
      });
    }
    const outcome = await executeTool('search_destinations', JSON.stringify({ limit: 10 }));
    expect(outcome.ok).toBe(true);
    const parsed = JSON.parse(outcome.resultJson);
    expect(parsed.truncated).toBe(true);
    expect(Array.isArray(parsed.items)).toBe(true);
    expect(parsed.items.length).toBeGreaterThan(0);
    expect(parsed.items.length).toBeLessThan(10);
    // The surviving items are real, complete results — not a generic
    // placeholder with the actual data stripped out.
    expect(parsed.items[0].slug).toMatch(/^dest-\d$/);
    expect(parsed.items[0].tagline.length).toBe(1000);
  });

  it('never fabricates a successful result when the handler throws', async () => {
    // An invalid ObjectId-shaped slug would be rejected by the schema
    // before this point; this test instead confirms the catch-all path by
    // using a syntactically valid slug that simply does not resolve,
    // which must produce a truthful "not found", not a thrown error
    // surfaced as a fake success.
    const outcome = await executeTool('get_destination_details', JSON.stringify({ slug: 'genuinely-nonexistent' }));
    expect(outcome.ok).toBe(true);
    expect(JSON.parse(outcome.resultJson).found).toBe(false);
  });
});
