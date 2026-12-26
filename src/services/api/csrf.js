// Shared CSRF helper for every mutating API call.

import { apiFetch } from './client.js';

export async function getCsrfToken({ signal } = {}) {
  const { csrfToken } = await apiFetch('/auth/csrf-token', { signal });
  return csrfToken;
}

export async function mutateWithCsrf(path, { method = 'POST', body, signal } = {}) {
  const csrfToken = await getCsrfToken({ signal });
  return apiFetch(path, { method, body, signal, headers: { 'x-csrf-token': csrfToken } });
}
