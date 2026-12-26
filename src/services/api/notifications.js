// Notification API client.

import { apiFetch } from './client.js';
import { mutateWithCsrf } from './csrf.js';

function toQueryString(params = {}) {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export function listNotifications(params = {}, { signal } = {}) {
  return apiFetch(`/notifications${toQueryString(params)}`, { signal });
}

export function markNotificationRead(id, { signal } = {}) {
  return mutateWithCsrf(`/notifications/${id}/read`, { method: 'PATCH', signal });
}

export function markAllNotificationsRead({ signal } = {}) {
  return mutateWithCsrf('/notifications/read-all', { method: 'POST', signal });
}
