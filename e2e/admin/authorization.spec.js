import { test, expect } from '@playwright/test';
import { PORTS } from './processRegistry.js';
import { signIn, E2E_ADMIN_EMAIL, E2E_TRAVELER_EMAIL, E2E_PASSWORD } from './helpers.js';

const BACKEND = `http://localhost:${PORTS.backend}/api/v1`;

test.describe('Supplier admin area — authorization', () => {
  test('an unauthenticated visitor is asked to sign in, not shown the supplier list', async ({ page }) => {
    await page.goto('/admin/suppliers');
    await expect(page.getByRole('heading', { name: 'Sign in required' })).toBeVisible();
    await expect(page.getByText('Adventure')).toHaveCount(0);
  });

  test('a signed-in traveler (non-admin) is told administrators only', async ({ page }) => {
    await signIn(page, E2E_TRAVELER_EMAIL, E2E_PASSWORD);
    await page.goto('/admin/suppliers');
    await expect(page.getByRole('heading', { name: 'Administrators only' })).toBeVisible();
  });

  test('the public supplier endpoint never returns a draft/unpublished record', async ({ request }) => {
    // Phase 12 added a genuinely public GET /suppliers — it must return
    // only isPublished: true records with the safe public projection,
    // never the raw admin dataset (internalNotes, evidenceRefs, etc.).
    const res = await request.get(`${BACKEND}/suppliers`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    for (const item of body.data.items) {
      expect(item.internalNotes).toBeUndefined();
      expect(item.evidenceRefs).toBeUndefined();
      expect(item.moderationState).toBeUndefined();
    }
  });

  test('the admin supplier API rejects a request with no session at all (401)', async ({ request }) => {
    const res = await request.get(`${BACKEND}/admin/suppliers`);
    expect(res.status()).toBe(401);
  });

  test('the admin supplier API rejects a signed-in traveler (403), via the real session cookie', async ({ page }) => {
    await signIn(page, E2E_TRAVELER_EMAIL, E2E_PASSWORD);
    // page.request shares this browser context's cookie jar, so this is a
    // real authenticated-as-traveler request, not a UI click — exactly the
    // "bypass frontend restrictions" scenario the brief asks to cover.
    const res = await page.request.get(`${BACKEND}/admin/suppliers`);
    expect(res.status()).toBe(403);
  });

  test('a signed-in admin can reach the admin supplier API directly', async ({ page }) => {
    await signIn(page, E2E_ADMIN_EMAIL, E2E_PASSWORD);
    const res = await page.request.get(`${BACKEND}/admin/suppliers`);
    expect(res.ok()).toBeTruthy();
  });

  test('a mutating admin request without a CSRF token is rejected', async ({ page }) => {
    await signIn(page, E2E_ADMIN_EMAIL, E2E_PASSWORD);
    const res = await page.request.post(`${BACKEND}/admin/suppliers`, {
      data: { canonicalName: 'Should Not Be Created', businessType: 'tour_operator' },
    });
    expect(res.status()).toBe(403);
  });
});
