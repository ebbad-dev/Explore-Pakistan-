import { describe, it, expect, vi, afterEach } from 'vitest';
import * as favorites from './favorites.js';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('listFavoriteSlugs', () => {
  it('reduces full destination records down to a flat slug array', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({
      success: true,
      data: { items: [{ slug: 'hunza', name: 'Hunza Valley' }, { slug: 'skardu', name: 'Skardu' }] },
    }));
    const slugs = await favorites.listFavoriteSlugs();
    expect(slugs).toEqual(['hunza', 'skardu']);
  });

  it('returns an empty array when nothing is favourited', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { items: [] } }));
    expect(await favorites.listFavoriteSlugs()).toEqual([]);
  });
});

describe('addFavorite / removeFavorite', () => {
  it('addFavorite fetches a CSRF token then POSTs /favorites/:slug', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }, 201));
    });
    await favorites.addFavorite('hunza');
    expect(calls[1].url).toContain('/favorites/hunza');
    expect(calls[1].opts.method).toBe('POST');
    expect(calls[1].opts.headers['x-csrf-token']).toBe('tok');
  });

  it('removeFavorite DELETEs /favorites/:slug', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });
    await favorites.removeFavorite('hunza');
    expect(calls[1].url).toContain('/favorites/hunza');
    expect(calls[1].opts.method).toBe('DELETE');
  });

  it('URL-encodes the slug', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });
    await favorites.addFavorite('weird slug/x');
    expect(calls[1].url).toContain(encodeURIComponent('weird slug/x'));
  });
});
