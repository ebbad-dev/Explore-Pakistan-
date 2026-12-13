import { test, expect } from '@playwright/test';
import { PORTS } from './processRegistry.js';
import { signIn, E2E_ADMIN_EMAIL, E2E_PASSWORD, uniqueSupplierName } from './helpers.js';

const BACKEND = `http://localhost:${PORTS.backend}/api/v1`;

// Phase 12's public read path: a supplier only ever appears on the real,
// public /partners page once an admin has approved + published it — the
// same real backend/frontend/DB stack supplier-workflow.spec.js uses, not
// a mocked page.
test('a published supplier appears honestly on the public /partners page; a draft never does', async ({ page, browser }) => {
  const supplierName = uniqueSupplierName('Shimshal River Guides');

  const adminPage = await browser.newPage();
  await signIn(adminPage, E2E_ADMIN_EMAIL, E2E_PASSWORD);

  await adminPage.goto('/admin/suppliers/new');
  await adminPage.getByLabel('Canonical name').fill(supplierName);
  await adminPage.getByRole('button', { name: 'Create supplier' }).click();
  await adminPage.waitForURL(/\/admin\/suppliers\/[a-f0-9]{24}$/);

  // Draft: not yet visible publicly.
  await page.goto('/partners');
  await page.getByLabel('Search partners').fill(supplierName);
  await expect(page.getByText(supplierName)).toHaveCount(0);

  await adminPage.getByLabel('Moderation state').selectOption('approved');
  await adminPage.getByRole('button', { name: 'Save changes' }).click();
  await expect(adminPage.getByText('Supplier updated.')).toBeVisible();
  await adminPage.getByRole('button', { name: 'Publish' }).click();
  await expect(adminPage.getByText('Supplier published.')).toBeVisible();

  // Published: now visible publicly, with its honest default statuses —
  // never a false "verified" claim for a record with no real evidence.
  await page.goto('/partners');
  await page.getByLabel('Search partners').fill(supplierName);
  await expect(page.getByText(supplierName)).toBeVisible();
  await expect(page.getByText(/Not independently verified/)).toBeVisible();
  await expect(page.getByText(/Government registration not checked/)).toBeVisible();
  await expect(page.getByText(/Licence not checked/)).toBeVisible();
  await expect(page.getByText(/no partnership agreement/)).toBeVisible();

  // Still never reachable through the admin-only API without a session.
  const unauthed = await page.request.get(`${BACKEND}/admin/suppliers`);
  expect(unauthed.status()).toBe(401);

  await adminPage.close();
});
