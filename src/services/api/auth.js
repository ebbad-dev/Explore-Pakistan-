// Real authentication against the Phase 5 backend — server-managed
// sessions via an httpOnly cookie, never a token in localStorage. Every
// state-changing call here first fetches a fresh CSRF token: the backend
// binds that token to the current session id (server/src/middleware/csrf.js),
// and login/logout regenerate the session id, so a token fetched earlier
// in the same page load can go stale. Fetching immediately before each
// mutation keeps this correct without the caller having to reason about it.

import { apiFetch } from './client.js';

async function getCsrfToken({ signal } = {}) {
  const { csrfToken } = await apiFetch('/auth/csrf-token', { signal });
  return csrfToken;
}

async function mutate(path, { method = 'POST', body, signal } = {}) {
  const csrfToken = await getCsrfToken({ signal });
  return apiFetch(path, { method, body, signal, headers: { 'x-csrf-token': csrfToken } });
}

export function register({ name, email, password, confirmPassword }, { signal } = {}) {
  return mutate('/auth/register', { body: { name, email, password, confirmPassword }, signal });
}

export function login({ email, password }, { signal } = {}) {
  return mutate('/auth/login', { body: { email, password }, signal });
}

export function logout({ signal } = {}) {
  return mutate('/auth/logout', { signal });
}

// GET — no CSRF needed, no session mutation. Used to restore/check the
// current session (e.g. on app load). Resolves to null on a 401 (no
// session, expired session, unverified-at-login never applies here since
// this is just "who am I") instead of throwing, since "not signed in" is
// an expected, non-error outcome for a guest visitor.
export async function getCurrentUser({ signal } = {}) {
  try {
    return await apiFetch('/auth/me', { signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    if (err.status === 401) return null;
    throw err;
  }
}

export function verifyEmail({ token }, { signal } = {}) {
  return mutate('/auth/verify-email', { body: { token }, signal });
}

export function resendVerification({ email }, { signal } = {}) {
  return mutate('/auth/resend-verification', { body: { email }, signal });
}

export function forgotPassword({ email }, { signal } = {}) {
  return mutate('/auth/forgot-password', { body: { email }, signal });
}

export function resetPassword({ token, password, confirmPassword }, { signal } = {}) {
  return mutate('/auth/reset-password', { body: { token, password, confirmPassword }, signal });
}

export function changePassword({ currentPassword, newPassword, confirmNewPassword }, { signal } = {}) {
  return mutate('/auth/change-password', { method: 'PATCH', body: { currentPassword, newPassword, confirmNewPassword }, signal });
}

export function updateMe({ name, profile }, { signal } = {}) {
  return mutate('/users/me', { method: 'PATCH', body: { name, profile }, signal });
}
