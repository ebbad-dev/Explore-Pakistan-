import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { Package } from '../src/modules/packages/package.model.js';
import { localConciergeReply, readDays, readTravellers, readBudget } from '../src/modules/concierge/localConcierge.js';
import { createOpenAiCompatibleProvider, createChainProvider } from '../src/services/ai/openAiCompatibleProvider.js';
import { ConciergeProviderError } from '../src/services/ai/aiProvider.js';

const destination = (o) => ({
  region: 'gilgit-baltistan', coordinates: { lat: 36.3, lng: 74.6 }, categories: ['mountains'],
  estimatedDuration: { minDays: 3, maxDays: 5 }, tagline: 'Peaks and peace.', highlights: ['Attabad Lake', 'Baltit Fort'], ...o,
});

describe('local concierge: reading the message', () => {
  it('reads days in English and Roman Urdu', () => {
    expect(readDays('plan 5 days in hunza')).toBe(5);
    expect(readDays('skardu ke liye 4 din ka plan')).toBe(4);
    expect(readDays('3 nights in lahore')).toBe(4);
    expect(readDays('a week up north')).toBe(7);
    expect(readDays('2 weeks')).toBe(14);
    expect(readDays('this weekend')).toBe(2);
    expect(readDays('somewhere peaceful')).toBeNull();
  });

  it('reads who is travelling', () => {
    expect(readTravellers('for 4 people')).toBe(4);
    expect(readTravellers('a couple from lahore')).toBe(2);
    expect(readTravellers('going solo')).toBe(1);
    expect(readTravellers('hunza trip')).toBeNull();
  });

  it('reads a budget in PKR, k and lakh, but not other numbers', () => {
    expect(readBudget('budget pkr 150,000')).toBe(150000);
    expect(readBudget('around 80k')).toBe(80000);
    expect(readBudget('2 lakh total')).toBe(200000);
    expect(readBudget('rs 50000')).toBe(50000);
    expect(readBudget('5 days with 2 kids')).toBeNull();
    expect(readBudget('k2 base camp')).toBeNull();
  });
});

describe('local concierge: replies from the catalogue', () => {
  beforeAll(async () => { await startTestDb(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => {
    await clearTestDb();
    await Destination.create([
      destination({ slug: 'hunza', name: 'Hunza Valley' }),
      destination({ slug: 'lahore', name: 'Lahore', region: 'punjab', categories: ['city', 'heritage', 'food'], coordinates: { lat: 31.5, lng: 74.3 }, estimatedDuration: { minDays: 2, maxDays: 3 }, highlights: ['Badshahi Mosque'], bestMonthsNote: 'October to March' }),
    ]);
    await Package.create({
      slug: 'hunza-classic', title: 'Hunza Classic', destinationSlugs: ['hunza'], priceAmount: 65000, priceBasis: 'per-person',
      durationLabel: '5 days', duration: { minDays: 5, maxDays: 5 }, priceVerifiedAt: new Date(),
      operator: { name: 'Test Tours', sourceUrl: 'https://example.com' },
    });
  });

  it('builds a real itinerary for a named place, days and travellers', async () => {
    const out = await localConciergeReply({ message: 'Plan 4 days in Hunza for a couple from Lahore' });
    expect(out.itinerary).toBeDefined();
    expect(out.itinerary.durationDays).toBe(4);
    expect(out.itinerary.travelerCount).toBe(2);
    // The starting city is not planned as a stop.
    expect(out.itinerary.destinationSlugs).toEqual(['hunza']);
    expect(out.text).toMatch(/4-day outline/);
  });

  it('understands Roman Urdu', async () => {
    const out = await localConciergeReply({ message: 'Hunza ke liye 3 din ka plan banayein' });
    expect(out.itinerary?.durationDays).toBe(3);
  });

  it('suggests a place from interests when none is named', async () => {
    const out = await localConciergeReply({ message: 'somewhere with history and good food' });
    expect(out.text).toContain('Lahore');
  });

  it('answers season questions from the listing', async () => {
    const out = await localConciergeReply({ message: 'best time to visit lahore?' });
    expect(out.text).toContain('October to March');
    expect(out.itinerary).toBeUndefined();
  });

  it('lists sourced package rates when asked about prices', async () => {
    const out = await localConciergeReply({ message: 'hunza tour packages price' });
    expect(out.text).toMatch(/Hunza Classic\*\*: from PKR 65,000 per person · 5 days/);
  });

  it('greets with real starting points when there is nothing to go on', async () => {
    const out = await localConciergeReply({ message: 'salam' });
    expect(out.text).toContain('Hunza Valley');
    expect(out.itinerary).toBeUndefined();
  });

  it('says so plainly when nothing matches', async () => {
    const out = await localConciergeReply({ message: 'beach holiday by the sea' });
    expect(out.text).toMatch(/could not match/i);
  });
});

describe('fallback LLM and provider chain', () => {
  const okBody = (message) => ({ ok: true, status: 200, json: async () => ({ choices: [{ message }], usage: { prompt_tokens: 5, completion_tokens: 3 } }) });

  it('sends Gemini a schema without null type arrays and reads a text reply', async () => {
    const fetchImpl = vi.fn(async () => okBody({ role: 'assistant', content: ' Hello ' }));
    const provider = createOpenAiCompatibleProvider({ kind: 'gemini', apiKey: 'k', fetchImpl });
    const tools = [{ type: 'function', function: { name: 't', parameters: { type: 'object', properties: { a: { type: ['string', 'null'], enum: ['x', null] } } } } }];
    const out = await provider.generateReply({ messages: [{ role: 'user', content: 'hi' }], instructions: 'sys', tools });
    expect(out.text).toBe('Hello');
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(fetchImpl.mock.calls[0][0]).toContain('generativelanguage.googleapis.com');
    expect(body.model).toBe('gemini-3.5-flash-lite');
    expect(body.models).toBeUndefined();
    expect(body.tools[0].function.parameters.properties.a).toEqual({ type: 'string', enum: ['x'] });
  });

  it('gives OpenRouter a list of free models to move through, or the ones named in its setting', async () => {
    const fetchImpl = vi.fn(async () => okBody({ role: 'assistant', content: 'hi' }));
    await createOpenAiCompatibleProvider({ kind: 'openrouter', apiKey: 'k', fetchImpl }).generateReply({ messages: [], instructions: 's' });
    const preset = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(preset.models.length).toBeGreaterThan(1);
    expect(preset.model).toBe(preset.models[0]);
    await createOpenAiCompatibleProvider({ kind: 'openrouter', apiKey: 'k', model: 'a/one:free, b/two:free', fetchImpl }).generateReply({ messages: [], instructions: 's' });
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toMatchObject({ model: 'a/one:free', models: ['a/one:free', 'b/two:free'] });
    await createOpenAiCompatibleProvider({ kind: 'openrouter', apiKey: 'k', model: 'only/one', fetchImpl }).generateReply({ messages: [], instructions: 's' });
    expect(JSON.parse(fetchImpl.mock.calls[2][1].body).models).toBeUndefined();
  });

  it('maps tool calls into the shared shape', async () => {
    const fetchImpl = vi.fn(async () => okBody({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search_destinations', arguments: '{"query":"hunza"}' } }] }));
    const provider = createOpenAiCompatibleProvider({ kind: 'openrouter', apiKey: 'k', fetchImpl });
    const out = await provider.generateReply({ messages: [], instructions: 'sys', tools: [] });
    expect(out.toolCalls).toEqual([{ id: 'c1', name: 'search_destinations', argumentsJson: '{"query":"hunza"}' }]);
  });

  it('turns HTTP failures into provider errors', async () => {
    const provider = createOpenAiCompatibleProvider({ kind: 'gemini', apiKey: 'k', fetchImpl: async () => ({ ok: false, status: 429 }) });
    await expect(provider.generateReply({ messages: [], instructions: 's' })).rejects.toMatchObject({ category: 'rate_limited', status: 503 });
  });

  it('hands a failed call to the next provider', async () => {
    const first = { name: 'groq', generateReply: vi.fn(async () => { throw new ConciergeProviderError('x', { category: 'rate_limited' }); }) };
    const second = { name: 'gemini', generateReply: vi.fn(async () => ({ text: 'from gemini' })) };
    const out = await createChainProvider([first, second]).generateReply({ messages: [] });
    expect(out.text).toBe('from gemini');
  });

  it('never hands on a cancelled request', async () => {
    const first = { name: 'groq', generateReply: async () => { throw new ConciergeProviderError('x', { category: 'aborted', status: 499 }); } };
    const second = { name: 'gemini', generateReply: vi.fn() };
    await expect(createChainProvider([first, second]).generateReply({ messages: [] })).rejects.toMatchObject({ category: 'aborted' });
    expect(second.generateReply).not.toHaveBeenCalled();
  });
});
