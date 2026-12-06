import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { startTestDb, stopTestDb, clearTestDb } from './dbTestHelper.js';
import { createApp } from '../src/app.js';
import { Destination } from '../src/modules/destinations/destination.model.js';
import { _resetAiProviderForTests, _setAiProviderForTests } from '../src/services/ai/index.js';

// These tests verify the *infrastructure* this milestone actually
// controls — that the correct, non-duplicated, chronologically-ordered
// conversation context reaches the provider on a follow-up turn, and that
// a tool call the model decides to make still executes correctly against
// real data. They script the provider to perform the behavior described
// in brief §6's scenarios A-H and assert the backend carries it through
// end to end. They do not, and cannot, prove that the live Groq model will
// always choose that exact behavior on its own — no live provider request
// was made anywhere in this suite (per brief §9), so the model's own
// judgment is not what is under test here; the conversation-context
// plumbing and tool execution around it are.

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
  return { role: 'assistant', content: null, tool_calls: toolCalls.map((tc) => ({ id: tc.id, type: 'function', function: { name: tc.name, arguments: tc.argumentsJson } })) };
}
function finalTurn(text) {
  return { text, toolCalls: null, assistantMessage: { role: 'assistant', content: text }, usage: { inputTokens: 5, outputTokens: 5 } };
}
function toolTurn(toolCalls) {
  return { text: null, toolCalls, assistantMessage: assistantToolMessage(toolCalls), usage: { inputTokens: 5, outputTokens: 5 } };
}
function scriptedProvider(turns) {
  let i = 0;
  const calls = [];
  return {
    name: 'fake',
    generateReply: async (args) => {
      // Snapshot `messages` at call time — concierge.service.js mutates
      // the same array in place (messages.push(...)) after this call
      // returns, so capturing the array by reference would let a later
      // push silently rewrite what an earlier call appears to have
      // received.
      calls.push({ ...args, messages: [...args.messages] });
      const t = turns[Math.min(i, turns.length - 1)];
      i += 1;
      return t;
    },
    _calls: calls,
  };
}

async function send(agent, body) {
  const csrf = await getCsrf(agent);
  return agent.post('/api/v1/concierge/chat').set('x-csrf-token', csrf).send(body);
}

describe('Concierge follow-up / multi-turn scenarios (Phase 10D)', () => {
  beforeAll(async () => { await startTestDb(); await Destination.init(); }, 180_000);
  afterAll(async () => { await stopTestDb(); });
  beforeEach(async () => { await clearTestDb(); _resetAiProviderForTests(); });
  afterEach(() => { _resetAiProviderForTests(); });

  it('Scenario A — budget reduction: retains the destination while recalculating a cheaper budget', async () => {
    await destinationFixture();
    const agent = request.agent(app);

    _setAiProviderForTests(scriptedProvider([
      toolTurn([toolCall('c1', 'get_destination_details', { slug: 'hunza-valley' })]),
      finalTurn('Here is a 5-day Hunza plan for two, around PKR 100,000.'),
    ]));
    const first = await send(agent, { message: 'Plan a five-day trip to Hunza for two people with a PKR 100,000 budget.' });
    expect(first.status).toBe(200);

    const provider2 = scriptedProvider([
      toolTurn([toolCall('c2', 'calculate_trip_budget', { travellers: 2, days: 5, transport: 10000, roomRate: 5000, nights: 4 })]),
      finalTurn('Here is a cheaper option for the same Hunza trip.'),
    ]);
    _setAiProviderForTests(provider2);
    const second = await send(agent, {
      message: 'Make it cheaper.',
      history: [{ role: 'user', content: 'Plan a five-day trip to Hunza for two people with a PKR 100,000 budget.' }, { role: 'assistant', content: first.body.data.reply }],
    });

    expect(second.status).toBe(200);
    const sentMessages = provider2._calls[0].messages;
    expect(sentMessages[0]).toEqual({ role: 'user', content: 'Plan a five-day trip to Hunza for two people with a PKR 100,000 budget.' });
    expect(sentMessages.at(-1)).toEqual({ role: 'user', content: 'Make it cheaper.' });
    expect(sentMessages.filter((m) => m.content === 'Make it cheaper.')).toHaveLength(1);
  });

  it('Scenario B — duration change: the follow-up itinerary call uses 4 days, not the original 5', async () => {
    await destinationFixture();
    const agent = request.agent(app);

    _setAiProviderForTests(scriptedProvider([finalTurn('Here is a 5-day Hunza plan.')]));
    const first = await send(agent, { message: 'Plan a five-day trip to Hunza.' });

    const provider2 = scriptedProvider([
      toolTurn([toolCall('c1', 'build_itinerary', { destinationSlugs: ['hunza-valley'], days: 4 })]),
      finalTurn('Updated to a 4-day plan.'),
    ]);
    _setAiProviderForTests(provider2);
    const second = await send(agent, {
      message: 'Actually, make it four days.',
      history: [{ role: 'user', content: 'Plan a five-day trip to Hunza.' }, { role: 'assistant', content: first.body.data.reply }],
    });

    expect(second.status).toBe(200);
    const toolResult = provider2._calls[1].messages.find((m) => m.role === 'tool');
    const parsed = JSON.parse(toolResult.content);
    expect(parsed.itinerary.days).toHaveLength(4);
  });

  it('Scenario C — traveler count: a later message updates the count used in the budget tool', async () => {
    await destinationFixture();
    const agent = request.agent(app);

    _setAiProviderForTests(scriptedProvider([finalTurn('Planning for two.')]));
    const first = await send(agent, { message: 'Plan for two people.' });

    const provider2 = scriptedProvider([
      toolTurn([toolCall('c1', 'calculate_trip_budget', { travellers: 5, days: 3, transport: 20000 })]),
      finalTurn('Updated the budget for five travelers.'),
    ]);
    _setAiProviderForTests(provider2);
    const second = await send(agent, {
      message: 'There will be five of us.',
      history: [{ role: 'user', content: 'Plan for two people.' }, { role: 'assistant', content: first.body.data.reply }],
    });

    expect(second.status).toBe(200);
    const toolResult = JSON.parse(provider2._calls[1].messages.find((m) => m.role === 'tool').content);
    expect(toolResult.travellers).toBe(5);
  });

  it('Scenario D — destination change: resolves the new destination instead of the original one', async () => {
    await destinationFixture({ slug: 'hunza-valley', name: 'Hunza Valley' });
    await destinationFixture({ slug: 'skardu', name: 'Skardu' });
    const agent = request.agent(app);

    _setAiProviderForTests(scriptedProvider([
      toolTurn([toolCall('c1', 'get_destination_details', { slug: 'hunza-valley' })]),
      finalTurn('Hunza Valley it is.'),
    ]));
    const first = await send(agent, { message: 'Plan a trip to Hunza.' });

    const provider2 = scriptedProvider([
      toolTurn([toolCall('c1', 'get_destination_details', { slug: 'skardu' })]),
      finalTurn('Here is Skardu instead.'),
    ]);
    _setAiProviderForTests(provider2);
    const second = await send(agent, {
      message: 'What about Skardu instead?',
      history: [{ role: 'user', content: 'Plan a trip to Hunza.' }, { role: 'assistant', content: first.body.data.reply }],
    });

    expect(second.status).toBe(200);
    const toolResult = JSON.parse(provider2._calls[1].messages.find((m) => m.role === 'tool').content);
    expect(toolResult.destination.slug).toBe('skardu');
  });

  it('Scenario E — add a destination: both destinations are retrieved via the destination tools', async () => {
    await destinationFixture({ slug: 'hunza-valley', name: 'Hunza Valley' });
    await destinationFixture({ slug: 'skardu', name: 'Skardu' });
    const agent = request.agent(app);

    _setAiProviderForTests(scriptedProvider([finalTurn('A 4-day Hunza trip.')]));
    const first = await send(agent, { message: 'Plan a four-day Hunza trip.' });

    const provider2 = scriptedProvider([
      toolTurn([toolCall('c1', 'build_itinerary', { destinationSlugs: ['hunza-valley', 'skardu'], days: 4 })]),
      finalTurn('Including both Hunza and Skardu in four days will be tight — here is a possible split, or we could extend the trip.'),
    ]);
    _setAiProviderForTests(provider2);
    const second = await send(agent, {
      message: 'Can we include Skardu as well?',
      history: [{ role: 'user', content: 'Plan a four-day Hunza trip.' }, { role: 'assistant', content: first.body.data.reply }],
    });

    expect(second.status).toBe(200);
    const toolResult = JSON.parse(provider2._calls[1].messages.find((m) => m.role === 'tool').content);
    const slugsUsed = toolResult.itinerary.days.flatMap((d) => d.stops.map((s) => s.destinationSlug));
    expect(new Set(slugsUsed)).toEqual(new Set(['hunza-valley', 'skardu']));
  });

  it('Scenario F — remove an activity: the follow-up is handled without re-adding the removed interest', async () => {
    const agent = request.agent(app);
    _setAiProviderForTests(scriptedProvider([finalTurn('Noted — nature and mountain activities.')]));
    const first = await send(agent, { message: 'I want nature and mountain activities.' });

    const provider2 = scriptedProvider([finalTurn('Removed hiking — keeping nature and mountain scenery without the hike.')]);
    _setAiProviderForTests(provider2);
    const second = await send(agent, {
      message: 'Remove hiking.',
      history: [{ role: 'user', content: 'I want nature and mountain activities.' }, { role: 'assistant', content: first.body.data.reply }],
    });

    expect(second.status).toBe(200);
    expect(second.body.data.reply.toLowerCase()).not.toContain('here is a hiking');
    const sentMessages = provider2._calls[0].messages;
    expect(sentMessages[0].content).toBe('I want nature and mountain activities.');
  });

  it('Scenario G — ambiguous follow-up: the scripted clarifying-question behavior passes straight through', async () => {
    const agent = request.agent(app);
    _setAiProviderForTests(scriptedProvider([finalTurn('Sure, here is an initial plan.')]));
    const first = await send(agent, { message: 'Plan a trip to Hunza.' });

    const provider2 = scriptedProvider([finalTurn('Happy to improve it — what specifically would you like me to change: the budget, the duration, or the activities?')]);
    _setAiProviderForTests(provider2);
    const second = await send(agent, {
      message: 'Make it better.',
      history: [{ role: 'user', content: 'Plan a trip to Hunza.' }, { role: 'assistant', content: first.body.data.reply }],
    });

    expect(second.status).toBe(200);
    expect(second.body.data.reply).toMatch(/what specifically/i);
  });

  it('Scenario H — new unrelated conversation: old travel history reaches the provider but does not force travel content', async () => {
    const agent = request.agent(app);
    _setAiProviderForTests(scriptedProvider([finalTurn('Sure, here is a Hunza plan.')]));
    const first = await send(agent, { message: 'Plan a trip to Hunza.' });

    const provider2 = scriptedProvider([finalTurn('Here is a Java binary search implementation...')]);
    _setAiProviderForTests(provider2);
    const second = await send(agent, {
      message: 'Write a Java binary search program.',
      history: [{ role: 'user', content: 'Plan a trip to Hunza.' }, { role: 'assistant', content: first.body.data.reply }],
    });

    expect(second.status).toBe(200);
    expect(second.body.data.reply).toMatch(/binary search/i);
    // The old context is still delivered (the backend never erases it),
    // but no tool was called and no travel content was forced — the
    // scripted "correct" response is returned exactly as given.
    expect(provider2._calls[0].messages.at(-1)).toEqual({ role: 'user', content: 'Write a Java binary search program.' });
  });
});
