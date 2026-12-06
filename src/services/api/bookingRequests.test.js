import { describe, it, expect, vi, afterEach } from 'vitest';
import * as bookingRequests from './bookingRequests.js';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

const serverRequest = {
  _id: 'req-1', requestNumber: 'EP-20260601-ABCDEF', status: 'pending',
  packageSnapshot: { slug: 'hunza-trek', title: 'Hunza Trek' },
};

describe('createBookingRequest', () => {
  it('fetches a CSRF token, POSTs the fields, and sends the Idempotency-Key header when given one', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: serverRequest }, 201));
    });

    const result = await bookingRequests.createBookingRequest(
      { packageSlug: 'hunza-trek', startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, preferredContactMethod: 'email' },
      { idempotencyKey: 'key-123' },
    );

    expect(calls[1].url).toContain('/booking-requests');
    expect(calls[1].opts.method).toBe('POST');
    expect(calls[1].opts.headers['x-csrf-token']).toBe('tok');
    expect(calls[1].opts.headers['Idempotency-Key']).toBe('key-123');
    expect(JSON.parse(calls[1].opts.body)).toEqual({ packageSlug: 'hunza-trek', startDate: '2026-07-01', endDate: '2026-07-06', travelerCount: 2, preferredContactMethod: 'email' });
    expect(result.requestNumber).toBe('EP-20260601-ABCDEF');
  });

  it('omits the Idempotency-Key header when none is given', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: serverRequest }, 201));
    });

    await bookingRequests.createBookingRequest({ packageSlug: 'hunza-trek' });
    expect(calls[1].opts.headers['Idempotency-Key']).toBeUndefined();
  });
});

describe('listMyBookingRequests / getMyBookingRequest / cancelMyBookingRequest', () => {
  it('listMyBookingRequests builds a query string from the given params', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve(jsonResponse({ success: true, data: { items: [serverRequest], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } } }));
    });

    await bookingRequests.listMyBookingRequests({ page: 2, limit: 10 });
    expect(calls[0].url).toContain('/booking-requests/my?page=2&limit=10');
  });

  it('getMyBookingRequest GETs /booking-requests/:id', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve(jsonResponse({ success: true, data: serverRequest }));
    });
    await bookingRequests.getMyBookingRequest('req-1');
    expect(calls[0].url).toContain('/booking-requests/req-1');
  });

  it('cancelMyBookingRequest fetches a CSRF token and POSTs to /:id/cancel with a reason', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { ...serverRequest, status: 'cancelled' } }));
    });

    const result = await bookingRequests.cancelMyBookingRequest('req-1', 'Changed plans.');
    expect(calls[1].url).toContain('/booking-requests/req-1/cancel');
    expect(JSON.parse(calls[1].opts.body)).toEqual({ reason: 'Changed plans.' });
    expect(result.status).toBe('cancelled');
  });
});

describe('newIdempotencyKey', () => {
  it('returns a different value on each call', () => {
    const a = bookingRequests.newIdempotencyKey();
    const b = bookingRequests.newIdempotencyKey();
    expect(a).not.toBe(b);
    expect(typeof a).toBe('string');
    expect(a.length).toBeGreaterThan(0);
  });
});
