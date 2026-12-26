// Shared helpers for the admin supplier-workflow E2E specs.
export const E2E_ADMIN_EMAIL = 'e2e-admin@example.invalid';
export const E2E_TRAVELER_EMAIL = 'e2e-traveler@example.invalid';
export const E2E_PASSWORD = 'E2eTestPassw0rd!';

export async function signIn(page, email, password) {
  await page.goto('/account');
  await page.getByLabel('Email').fill(email);
  // getByLabel alone is ambiguous — the password-visibility toggle button is also accessibly labeled "Password" adjacent to
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // The sign-in form posts without changing the URL, so waiting on the URL is vacuous — it resolves immediately
  await page.getByRole('button', { name: 'Sign out' }).waitFor();
}

// A unique-enough supplier name per test run, so repeated runs against the same ephemeral database never collide on name
export function uniqueSupplierName(label) {
  return `${label} ${Date.now()}-${Math.floor(Math.random() * 10_000)}`;
}
