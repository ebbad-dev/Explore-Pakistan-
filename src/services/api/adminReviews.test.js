import { describe, it, expect, vi, afterEach } from 'vitest';
import * as adminApi from './admin.js';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('listAdminReviews', () => {
  it('uses the admin reviews route and passes status/destinationSlug/page/limit', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve(jsonResponse({ success: true, data: { items: [], pagination: {} } }));
    });
    await adminApi.listAdminReviews({ status: 'pending', destinationSlug: 'hunza', page: 2, limit: 20 });
    expect(calls[0].url).toContain('/admin/reviews');
    expect(calls[0].url).toContain('status=pending');
    expect(calls[0].url).toContain('destinationSlug=hunza');
    expect(calls[0].url).toContain('page=2');
    expect(calls[0].url).toContain('limit=20');
    expect(calls[0].opts.method).toBe('GET');
  });

  it('omits an undefined destinationSlug rather than sending it empty', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve(jsonResponse({ success: true, data: { items: [], pagination: {} } }));
    });
    await adminApi.listAdminReviews({ status: 'all', destinationSlug: undefined, page: 1, limit: 20 });
    expect(calls[0].url).not.toContain('destinationSlug');
    expect(calls[0].url).toContain('status=all');
  });
});

describe('getAdminReview', () => {
  it('uses the admin review detail route with the given id', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve(jsonResponse({ success: true, data: { id: 'r1' } }));
    });
    await adminApi.getAdminReview('r1');
    expect(calls[0].url).toContain('/admin/reviews/r1');
    expect(calls[0].opts.method).toBe('GET');
  });
});

describe('publishReview / rejectReview / deleteAdminReview', () => {
  it('publishReview fetches a CSRF token then PATCHes {status: "published"}, never a moderator id or timestamp', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });
    await adminApi.publishReview('r1');
    expect(calls[1].url).toContain('/admin/reviews/r1/status');
    expect(calls[1].opts.method).toBe('PATCH');
    expect(calls[1].opts.headers['x-csrf-token']).toBe('tok');
    const body = JSON.parse(calls[1].opts.body);
    expect(body).toEqual({ status: 'published' });
    expect(body.moderatedByAdminId).toBeUndefined();
    expect(body.moderatedAt).toBeUndefined();
  });

  it('rejectReview PATCHes {status: "rejected", reason}', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });
    await adminApi.rejectReview('r1', 'Not a genuine description.');
    expect(calls[1].opts.method).toBe('PATCH');
    expect(JSON.parse(calls[1].opts.body)).toEqual({ status: 'rejected', reason: 'Not a genuine description.' });
  });

  it('deleteAdminReview fetches a CSRF token then DELETEs /admin/reviews/:id', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });
    await adminApi.deleteAdminReview('r1');
    expect(calls[1].url).toContain('/admin/reviews/r1');
    expect(calls[1].opts.method).toBe('DELETE');
  });

  it('propagates API errors', async () => {
    globalThis.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: false, message: 'This review is already "published".' }, 409));
    });
    await expect(adminApi.publishReview('r1')).rejects.toThrow('This review is already "published".');
  });
});
