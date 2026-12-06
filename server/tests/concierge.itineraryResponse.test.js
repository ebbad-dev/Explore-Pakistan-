import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { Trip } from '../src/modules/trips/trip.model.js';
import { _resetAiProviderForTests, _setAiProviderForTests } from '../src/services/ai/index.js';

// Phase 10E: structured itinerary generation, additive response shape,
// orchestration's "prefer the last build_itinerary result", and no
// persistence of any kind.

const app = createApp();

async function getCsrf(agent) {
  const res = await agent.get('/api/v1/auth/csrf-token');
  return res.body.data.csrfToken;
}

function destinationFixture(overrides = {}) {
  return Destination.create({
    slug: 'hunza-valley', name: 'Hunza Valley', region: 'gilgit-baltistan',
    coordinates: { lat: 36.3, lng: 74.6 }, categories: ['mountains'],
    estimatedDuration: { minDays: 3, maxDays: 5 }, tagline: 'Peaks and peace.',
    highlights: ['Attabad Lake'],
    ...overrides,
  });
}

function toolCall(id, name, args) {
  return { id, name, argumentsJson: JSON.stringify(args) };
}

function assistantToolMessage(toolCalls) {
  return {
    role: 'assistant', content: null,
    tool_calls: toolCalls.map((tc) => ({ id: tc.id, type: 'function', function: { name: tc.name, arguments: tc.argumentsJson } })),
  };
}

function scriptedProvider(turns) {
  let i = 0;
  const calls = [];
  return {
    name: 'fake',
    generateReply: async (args) => {
      calls.push({ ...args, messages: [...args.messages] });
      const turn = turns[Math.min(i, turns.length - 1)];
      i += 1;
      return turn;
    },
    _calls: calls,
  };
}

function finalTurn(text) {
  return { text, toolCalls: null, assistantMessage: { role: 'assistant', content: text }, usage: { inputTokens: 5, outputTokens: 5 } };
}

function toolTurn(toolCalls) {
  return { text: null, toolCalls, assistantMessage: assistantToolMessage(toolCalls), usage: { inputTokens: 5, outputTokens: 5 } };
}

describe('Concierge structured itinerary response (Phase 10E)', () => {
  beforeAll(async () => { await startTestDb(); await Destination.init(); await Trip.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); _resetAiProviderForTests(); });
  afterEach(() => { _resetAiProviderForTests(); });

  it('attaches a validated itinerary additively, without changing the meaning or presence of reply', async () => {
    await destinationFixture();
    const provider = scriptedProvider([
      toolTurn([toolCall('c1', 'build_itinerary', { destinationSlugs: ['hunza-valley'], days: 3 })]),
      finalTurn('Here is a 3-day Hunza plan.'),
    ]);
    _setAiProviderForTests(provider);

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/concierge/chat').set('x-csrf-token', csrf).send({ message: 'Plan a 3-day trip to Hunza.' });

    expect(res.status).toBe(200);
    expect(res.body.data.reply).toBe('Here is a 3-day Hunza plan.');
    expect(res.body.data.itinerary).toBeTruthy();
    expect(res.body.data.itinerary.durationDays).toBe(3);
    expect(res.body.data.itinerary.days).toHaveLength(3);
  });

  it('omits the itinerary field entirely when no build_itinerary call happened this turn', async () => {
    await destinationFixture();
    const provider = scriptedProvider([
      toolTurn([toolCall('c1', 'search_destinations', { query: 'Hunza' })]),
      finalTurn('Hunza Valley is a great choice.'),
    ]);
    _setAiProviderForTests(provider);

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/concierge/chat').set('x-csrf-token', csrf).send({ message: 'Tell me about Hunza.' });

    expect(res.status).toBe(200);
    expect(res.body.data.itinerary).toBeUndefined();
  });

  it('never parses an itinerary out of the model\'s own prose — a model that merely describes a plan in text gets no itinerary field', async () => {
    const provider = scriptedProvider([
      finalTurn('Day 1: Hunza. Day 2: Skardu. Day 3: return.'),
    ]);
    _setAiProviderForTests(provider);

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/concierge/chat').set('x-csrf-token', csrf).send({ message: 'Describe a 3-day plan.' });

    expect(res.status).toBe(200);
    expect(res.body.data.itinerary).toBeUndefined();
  });

  it('when build_itinerary is called more than once in a turn, the response carries the last (most-refined) result', async () => {
    await destinationFixture({ slug: 'hunza-valley', name: 'Hunza Valley' });
    await destinationFixture({ slug: 'skardu', name: 'Skardu', coordinates: { lat: 35.3, lng: 75.6 } });
    const provider = scriptedProvider([
      toolTurn([
        toolCall('c1', 'build_itinerary', { destinationSlugs: ['hunza-valley'], days: 5 }),
        toolCall('c2', 'build_itinerary', { destinationSlugs: ['skardu'], days: 3 }),
      ]),
      finalTurn('Here is the refined 3-day Skardu plan.'),
    ]);
    _setAiProviderForTests(provider);

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/concierge/chat').set('x-csrf-token', csrf).send({ message: 'Plan a trip, then refine it.' });

    expect(res.status).toBe(200);
    expect(res.body.data.itinerary.durationDays).toBe(3);
    expect(res.body.data.itinerary.destinationSlugs).toEqual(['skardu']);
  });

  it('a failed build_itinerary call (unresolvable destination) never attaches a fabricated itinerary', async () => {
    const provider = scriptedProvider([
      toolTurn([toolCall('c1', 'build_itinerary', { destinationSlugs: ['nowhere-real'], days: 2 })]),
      finalTurn('I could not find that destination.'),
    ]);
    _setAiProviderForTests(provider);

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/concierge/chat').set('x-csrf-token', csrf).send({ message: 'Plan a trip to Nowhereland.' });

    expect(res.status).toBe(200);
    expect(res.body.data.itinerary).toBeUndefined();
  });

  it('preserves an itinerary captured before the orchestration limit was hit, alongside the honest fallback text', async () => {
    await destinationFixture();
    const provider = scriptedProvider([
      toolTurn([toolCall('c1', 'build_itinerary', { destinationSlugs: ['hunza-valley'], days: 2 })]),
      toolTurn([toolCall('c2', 'search_destinations', {})]),
      toolTurn([toolCall('c3', 'search_destinations', {})]),
    ]);
    _setAiProviderForTests(provider);

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/concierge/chat').set('x-csrf-token', csrf).send({ message: 'Plan, then keep refining forever.' });

    expect(res.status).toBe(200);
    expect(res.body.data.reply).toMatch(/wasn't able to finish|narrow down/i);
    expect(res.body.data.itinerary).toBeTruthy();
    expect(res.body.data.itinerary.destinationSlugs).toEqual(['hunza-valley']);
  });

  it('never creates, modifies, or persists any Trip document, in any scenario', async () => {
    await destinationFixture();
    const before = await Trip.countDocuments({});
    const provider = scriptedProvider([
      toolTurn([toolCall('c1', 'build_itinerary', { destinationSlugs: ['hunza-valley'], days: 3, budgetAmount: 80000, travelerCount: 4 })]),
      finalTurn('Here is a 3-day plan for four people.'),
    ]);
    _setAiProviderForTests(provider);

    const agent = request.agent(app);
    const csrf = await getCsrf(agent);
    const res = await agent.post('/api/v1/concierge/chat').set('x-csrf-token', csrf).send({ message: 'Plan a 3-day trip for 4 people, PKR 80,000 budget.' });

    expect(res.status).toBe(200);
    expect(res.body.data.itinerary).toBeTruthy();
    expect(await Trip.countDocuments({})).toBe(before);
  });
});
