import { describe, it, expect, vi, afterEach } from 'vitest';
import { apiFetch, fetchAllPages, ApiError, resolveApiBaseUrl } from './client.js';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('apiFetch', () => {
  it('returns data on a successful envelope', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { foo: 'bar' } }));
    const data = await apiFetch('/destinations');
    expect(data).toEqual({ foo: 'bar' });
  });

  it('throws ApiError with the server message on a failure envelope', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ success: false, message: 'Bad request', errors: [{ field: 'region' }] }, 400));
    await expect(apiFetch('/destinations')).rejects.toMatchObject({ message: 'Bad request', status: 400, errors: [{ field: 'region' }] });
  });

  it('throws ApiError when the network request itself fails', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down'));
    await expect(apiFetch('/destinations')).rejects.toBeInstanceOf(ApiError);
  });

  it('throws ApiError when the response body is not valid JSON', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.reject(new Error('not json')) });
    await expect(apiFetch('/destinations')).rejects.toBeInstanceOf(ApiError);
  });

  it('re-throws AbortError unwrapped so callers can detect a deliberate cancel', async () => {
    const abortErr = new Error('aborted');
    abortErr.name = 'AbortError';
    globalThis.fetch = vi.fn().mockRejectedValue(abortErr);
    await expect(apiFetch('/destinations')).rejects.toBe(abortErr);
  });
});

describe('fetchAllPages', () => {
  it('stops after one page when totalPages is 1', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({
      success: true,
      data: { items: [{ id: 1 }, { id: 2 }], pagination: { page: 1, totalPages: 1 } },
    }));
    const items = await fetchAllPages('/destinations');
    expect(items).toEqual([{ id: 1 }, { id: 2 }]);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('walks every page and concatenates items', async () => {
    let call = 0;
    globalThis.fetch = vi.fn().mockImplementation(() => {
      call += 1;
      return Promise.resolve(jsonResponse({
        success: true,
        data: { items: [{ id: call }], pagination: { page: call, totalPages: 3 } },
      }));
    });
    const items = await fetchAllPages('/destinations');
    expect(items).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
  });
});

describe('deployment API origin', () => {
  it('defaults production builds to a same-origin API, never browser localhost', () => {
    expect(resolveApiBaseUrl(undefined, true)).toBe('/api/v1');
    expect(resolveApiBaseUrl('  ', true)).toBe('/api/v1');
  });
  it('preserves local development and an explicitly configured API', () => {
    expect(resolveApiBaseUrl(undefined, false)).toBe('http://localhost:4000/api/v1');
    expect(resolveApiBaseUrl(' https://api.example.invalid/api/v1/ ', true)).toBe('https://api.example.invalid/api/v1');
  });
});