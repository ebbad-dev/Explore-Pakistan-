import { describe, it, expect, vi, afterEach } from 'vitest';
import * as reviews from './reviews.js';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('fetchDestinationReviews', () => {
  it('uses the public destination-review route', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve(jsonResponse({ success: true, data: { items: [], pagination: {}, summary: { average: null, count: 0, distribution: {} } } }));
    });
    await reviews.fetchDestinationReviews('hunza-valley');
    expect(calls[0].url).toContain('/reviews/destination/hunza-valley');
    expect(calls[0].opts.method).toBe('GET');
  });

  it('passes pagination and sorting query parameters', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve(jsonResponse({ success: true, data: { items: [], pagination: {}, summary: {} } }));
    });
    await reviews.fetchDestinationReviews('hunza-valley', { page: 2, limit: 5, sort: 'highest' });
    expect(calls[0].url).toContain('page=2');
    expect(calls[0].url).toContain('limit=5');
    expect(calls[0].url).toContain('sort=highest');
  });

  it('URL-encodes the destination slug', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve(jsonResponse({ success: true, data: { items: [], pagination: {}, summary: {} } }));
    });
    await reviews.fetchDestinationReviews('weird slug/x');
    expect(calls[0].url).toContain(encodeURIComponent('weird slug/x'));
  });
});

describe('listMyReviews', () => {
  it('uses the authenticated own-review route', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve(jsonResponse({ success: true, data: { items: [], pagination: {} } }));
    });
    await reviews.listMyReviews({ page: 1, limit: 20 });
    expect(calls[0].url).toContain('/reviews/my');
    expect(calls[0].url).toContain('page=1');
    expect(calls[0].opts.method).toBe('GET');
  });
});

describe('createReview / updateReview / deleteReview', () => {
  it('createReview fetches a CSRF token then POSTs /reviews', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { id: 'r1' } }, 201));
    });
    await reviews.createReview({ destinationSlug: 'hunza-valley', rating: 5 });
    expect(calls[0].url).toContain('/auth/csrf-token');
    expect(calls[1].url).toContain('/reviews');
    expect(calls[1].opts.method).toBe('POST');
    expect(calls[1].opts.headers['x-csrf-token']).toBe('tok');
    expect(JSON.parse(calls[1].opts.body)).toEqual({ destinationSlug: 'hunza-valley', rating: 5 });
  });

  it('updateReview fetches a CSRF token then PATCHes /reviews/:id', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });
    await reviews.updateReview('r1', { rating: 3 });
    expect(calls[1].url).toContain('/reviews/r1');
    expect(calls[1].opts.method).toBe('PATCH');
    expect(calls[1].opts.headers['x-csrf-token']).toBe('tok');
  });

  it('deleteReview fetches a CSRF token then DELETEs /reviews/:id', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });
    await reviews.deleteReview('r1');
    expect(calls[1].url).toContain('/reviews/r1');
    expect(calls[1].opts.method).toBe('DELETE');
  });

  it('propagates API errors', async () => {
    globalThis.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: false, message: 'You have already reviewed this destination.' }, 409));
    });
    await expect(reviews.createReview({ destinationSlug: 'hunza-valley', rating: 5 })).rejects.toThrow('You have already reviewed this destination.');
  });
});

describe('findMyReviewForDestination', () => {
  it('walks every page of /reviews/my and returns the review matching the destination slug', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url) => {
      calls.push(url);
      if (url.includes('page=1')) {
        return Promise.resolve(jsonResponse({
          success: true,
          data: {
            items: [{ id: 'r1', destination: { name: 'Hunza', slug: 'hunza' }, rating: 5 }],
            pagination: { page: 1, limit: 50, totalItems: 100, totalPages: 2 },
          },
        }));
      }
      return Promise.resolve(jsonResponse({
        success: true,
        data: {
          items: [{ id: 'r2', destination: { name: 'Skardu', slug: 'skardu' }, rating: 4 }],
          pagination: { page: 2, limit: 50, totalItems: 100, totalPages: 2 },
        },
      }));
    });

    const found = await reviews.findMyReviewForDestination('skardu');
    expect(found.id).toBe('r2');
    expect(calls.some((u) => u.includes('page=1'))).toBe(true);
    expect(calls.some((u) => u.includes('page=2'))).toBe(true);
  });

  it('returns null when no review matches', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({
      success: true,
      data: { items: [{ id: 'r1', destination: { name: 'Hunza', slug: 'hunza' }, rating: 5 }], pagination: { page: 1, limit: 50, totalItems: 1, totalPages: 1 } },
    }));
    expect(await reviews.findMyReviewForDestination('skardu')).toBeNull();
  });
});
