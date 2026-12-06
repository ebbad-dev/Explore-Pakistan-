// Shared CSRF helper for every mutating API call (auth, trips, favorites).
// The backend binds a CSRF token to the current session id and
// login/logout regenerate that id, so a token fetched earlier in the page
// load can go stale — fetching a fresh one immediately before each
// mutation keeps this correct without every caller having to reason about
// session timing (see server/src/middleware/csrf.js).

import { apiFetch } from './client.js';

export async function getCsrfToken({ signal } = {}) {
  const { csrfToken } = await apiFetch('/auth/csrf-token', { signal });
  return csrfToken;
}

export async function mutateWithCsrf(path, { method = 'POST', body, signal } = {}) {
  const csrfToken = await getCsrfToken({ signal });
  return apiFetch(path, { method, body, signal, headers: { 'x-csrf-token': csrfToken } });
}
