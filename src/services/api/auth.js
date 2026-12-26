// Real authentication against the Phase 5 backend — server-managed sessions via an httpOnly cookie

import { apiFetch, API_BASE_URL } from './client.js';
import { mutateWithCsrf as mutate } from './csrf.js';

export function googleStatus({ signal } = {}) { return apiFetch('/auth/google/status', { signal }); }
export const googleSignInUrl = () => API_BASE_URL + '/auth/google/start';

export function register({ name, email, password, confirmPassword }, { signal } = {}) {
  return mutate('/auth/register', { body: { name, email, password, confirmPassword }, signal });
}

export function login({ email, password }, { signal } = {}) {
  return mutate('/auth/login', { body: { email, password }, signal });
}

export function logout({ signal } = {}) {
  return mutate('/auth/logout', { signal });
}

// GET — no CSRF needed, no session mutation.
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
