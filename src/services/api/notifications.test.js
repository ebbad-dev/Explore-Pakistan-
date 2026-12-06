import { describe, it, expect, vi, afterEach } from 'vitest';
import * as notifications from './notifications.js';

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('listNotifications', () => {
  it('uses the notifications route and passes pagination parameters', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      return Promise.resolve(jsonResponse({ success: true, data: { items: [], unreadCount: 0, pagination: {} } }));
    });
    await notifications.listNotifications({ page: 1, limit: 20 });
    expect(calls[0].url).toContain('/notifications');
    expect(calls[0].url).toContain('page=1');
    expect(calls[0].url).toContain('limit=20');
    expect(calls[0].opts.method).toBe('GET');
  });
});

describe('markNotificationRead / markAllNotificationsRead', () => {
  it('markNotificationRead fetches a CSRF token then PATCHes /notifications/:id/read', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });
    await notifications.markNotificationRead('n1');
    expect(calls[1].url).toContain('/notifications/n1/read');
    expect(calls[1].opts.method).toBe('PATCH');
    expect(calls[1].opts.headers['x-csrf-token']).toBe('tok');
  });

  it('markAllNotificationsRead fetches a CSRF token then POSTs /notifications/read-all', async () => {
    const calls = [];
    globalThis.fetch = vi.fn().mockImplementation((url, opts) => {
      calls.push({ url, opts });
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });
    await notifications.markAllNotificationsRead();
    expect(calls[1].url).toContain('/notifications/read-all');
    expect(calls[1].opts.method).toBe('POST');
  });

  it('propagates API errors', async () => {
    globalThis.fetch = vi.fn().mockImplementation((url) => {
      if (url.includes('/auth/csrf-token')) return Promise.resolve(jsonResponse({ success: true, data: { csrfToken: 'tok' } }));
      return Promise.resolve(jsonResponse({ success: false, message: 'Notification not found.' }, 404));
    });
    await expect(notifications.markNotificationRead('missing')).rejects.toThrow('Notification not found.');
  });
});
