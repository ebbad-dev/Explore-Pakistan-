import { describe, it, expect, vi, afterEach } from 'vitest';
import { sendConciergeMessage } from './concierge.js';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('sendConciergeMessage', () => {
  it('fetches a CSRF token and POSTs to /concierge/chat with the message', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { reply: 'Hello!', itinerary: null } }));
    });

    const result = await sendConciergeMessage({ message: 'Plan a trip to Hunza.' });

    expect(calls[1].url).toContain('/concierge/chat');
    expect(calls[1].opts.method).toBe('POST');
    expect(calls[1].opts.headers['x-csrf-token']).toBe('tok');
    expect(JSON.parse(calls[1].opts.body)).toEqual({ message: 'Plan a trip to Hunza.' });
    expect(result).toEqual({ reply: 'Hello!', itinerary: null, mode: 'assistant' });
  });

  it('serializes history as role/content pairs only, dropping any other property', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { reply: 'Sure.', itinerary: null } }));
    });

    await sendConciergeMessage({
      message: 'Make it cheaper.',
      history: [
        { id: 'm1', role: 'user', content: 'Plan a trip to Hunza.', status: 'done' },
        { id: 'm2', role: 'assistant', content: 'Here is a plan.', itinerary: { title: 'x' } },
      ],
    });

    const sentBody = JSON.parse(calls[1].opts.body);
    expect(sentBody.history).toEqual([
      { role: 'user', content: 'Plan a trip to Hunza.' },
      { role: 'assistant', content: 'Here is a plan.' },
    ]);
  });

  it('omits the history field entirely when there is none', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { reply: 'Hi.', itinerary: null } }));
    });

    await sendConciergeMessage({ message: 'Hi' });
    expect('history' in JSON.parse(calls[1].opts.body)).toBe(false);
  });

  it('trims history to the most recent messages before sending', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { reply: 'Ok.', itinerary: null } }));
    });

    const longHistory = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content: `msg ${i}` }));
    await sendConciergeMessage({ message: 'latest', history: longHistory });

    const sentBody = JSON.parse(calls[1].opts.body);
    expect(sentBody.history.length).toBeLessThanOrEqual(12);
    expect(sentBody.history.at(-1)).toEqual({ role: 'assistant', content: 'msg 19' });
  });

  it('preserves a real validated itinerary object as-is, never stringifying it', async () => {
    const itinerary = { title: 'Hunza — 3 days', durationDays: 3, days: [{ id: 'day_1', dayNumber: 1, notes: 'x', stops: [] }] };
    globalThis.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { reply: 'Here is a 3-day plan.', itinerary } }));
    });

    const result = await sendConciergeMessage({ message: 'Plan a 3-day trip to Hunza.' });
    expect(result.itinerary).toEqual(itinerary);
    expect(typeof result.itinerary).toBe('object');
  });

  it('propagates a server failure as an ApiError-shaped rejection', async () => {
    globalThis.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: false, message: 'The travel assistant is temporarily unavailable. Please try again shortly.' }, 503));
    });

    await expect(sendConciergeMessage({ message: 'Hi' })).rejects.toMatchObject({
      message: 'The travel assistant is temporarily unavailable. Please try again shortly.',
      status: 503,
    });
  });

  it('passes an AbortSignal through to the underlying fetch calls', async () => {
    const controller = new AbortController();
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { reply: 'Hi.', itinerary: null } }));
    });

    await sendConciergeMessage({ message: 'Hi' }, { signal: controller.signal });
    expect(calls.every((c) => c.opts.signal === controller.signal)).toBe(true);
  });
});
