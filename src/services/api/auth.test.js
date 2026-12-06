import { describe, it, expect, vi, afterEach } from 'vitest';
import * as auth from './auth.js';
import { ApiError } from './client.js';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('mutating auth calls fetch a fresh CSRF token first', () => {
  it('login: fetches /auth/csrf-token, then POSTs with the token in a header', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) {
        return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok-123' } }));
      }
      return Promise.resolve(jsonResponse({ success: true, data: { id: 'u1', email: 'a@b.com' } }));
    });

    const result = await auth.login({ email: 'a@b.com', password: 'password123' });

    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain('/auth/csrf-token');
    expect(calls[1].url).toContain('/auth/login');
    expect(calls[1].opts.method).toBe('POST');
    expect(calls[1].opts.headers['x-csrf-token']).toBe('tok-123');
    expect(JSON.parse(calls[1].opts.body)).toEqual({ email: 'a@b.com', password: 'password123' });
    expect(result).toEqual({ id: 'u1', email: 'a@b.com' });
  });

  it('register: sends name/email/password/confirmPassword', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { id: 'u2' } }, 201));
    });

    await auth.register({ name: 'A', email: 'a@b.com', password: 'password123', confirmPassword: 'password123' });
    expect(JSON.parse(calls[1].opts.body)).toEqual({ name: 'A', email: 'a@b.com', password: 'password123', confirmPassword: 'password123' });
  });

  it('changePassword: uses PATCH', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });

    await auth.changePassword({ currentPassword: 'old12345', newPassword: 'new123456', confirmNewPassword: 'new123456' });
    expect(calls[1].opts.method).toBe('PATCH');
  });

  it('updateMe: PATCHes /users/me with a csrf token', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: { name: 'New Name' } }));
    });

    const result = await auth.updateMe({ name: 'New Name' });
    expect(calls[1].url).toContain('/users/me');
    expect(calls[1].opts.method).toBe('PATCH');
    expect(result).toEqual({ name: 'New Name' });
  });
});

describe('getCurrentUser', () => {
  it('returns the user on success', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: { id: 'u1' } }));
    const result = await auth.getCurrentUser();
    expect(result).toEqual({ id: 'u1' });
  });

  it('resolves to null on a 401 (no session / guest)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ success: false, message: 'Authentication required.' }, 401));
    const result = await auth.getCurrentUser();
    expect(result).toBeNull();
  });

  it('rethrows on a non-401 error', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse({ success: false, message: 'Server error' }, 500));
    await expect(auth.getCurrentUser()).rejects.toBeInstanceOf(ApiError);
  });

  it('rethrows AbortError unwrapped', async () => {
    const abortErr = new Error('aborted');
    abortErr.name = 'AbortError';
    globalThis.fetch = vi.fn().mockRejectedValue(abortErr);
    await expect(auth.getCurrentUser()).rejects.toBe(abortErr);
  });
});
