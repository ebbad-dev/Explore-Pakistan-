// Shared helpers for the admin supplier-workflow E2E specs. Mirrors
// server/src/scripts/e2eSeedUsers.js's account constants exactly — kept
// as a separate, duplicated copy rather than a cross-workspace import,
// since the frontend E2E harness and the backend seeding script are two
// different Node workspaces with their own dependency trees.
export const E2E_ADMIN_EMAIL = 'e2e-admin@example.invalid';
export const E2E_TRAVELER_EMAIL = 'e2e-traveler@example.invalid';
export const E2E_PASSWORD = 'E2eTestPassw0rd!';

export async function signIn(page, email, password) {
  await page.goto('/account');
  await page.getByLabel('Email').fill(email);
  // getByLabel('Password') alone is ambiguous — the password-visibility
  // toggle button is also accessibly labeled "Password" adjacent to it, so
  // scope to the actual textbox role.
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // The sign-in form posts without changing the URL (it's already on
  // /account before and after), so waiting on the URL is vacuous — it
  // resolves immediately, before the sign-in request even completes. The
  // real signal that the session is established is the account view
  // replacing the sign-in form, which shows a "Sign out" button.
  await page.getByRole('button', { name: 'Sign out' }).waitFor();
}

// A unique-enough supplier name per test run, so repeated runs against the
// same (session-lived) ephemeral database never collide on name alone —
// the backend never deduplicates by canonicalName.
export function uniqueSupplierName(label) {
  return `${label} ${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
}
