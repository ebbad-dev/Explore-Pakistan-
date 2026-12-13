import { test, expect } from '@playwright/test';
import { PORTS } from './processRegistry.js';
import { signIn, E2E_ADMIN_EMAIL, E2E_TRAVELER_EMAIL, E2E_PASSWORD, uniqueSupplierName } from './helpers.js';

const BACKEND = `http://localhost:${PORTS.backend}/api/v1`;

// Phase 12 — the full supplier-enquiry lifecycle through the real
// frontend, backend and database: a traveler sends an enquiry from the
// public /partners page, an admin sees and acts on it, and the traveler
// sees the update. Never a confirmed booking anywhere in this flow.
test('a traveler enquiry reaches the admin, who acknowledges it; the traveler sees the update', async ({ page, browser }) => {
  const supplierName = uniqueSupplierName('Shimshal River Guides');

  const adminPage = await browser.newPage();
  await signIn(adminPage, E2E_ADMIN_EMAIL, E2E_PASSWORD);
  await adminPage.goto('/admin/suppliers/new');
  await adminPage.getByLabel('Canonical name').fill(supplierName);
  await adminPage.getByRole('button', { name: 'Create supplier' }).click();
  await adminPage.waitForURL(/\/admin\/suppliers\/[a-f0-9]{24}$/);
  await adminPage.getByLabel('Moderation state').selectOption('approved');
  await adminPage.getByRole('button', { name: 'Save changes' }).click();
  await expect(adminPage.getByText('Supplier updated.')).toBeVisible();
  await adminPage.getByRole('button', { name: 'Publish' }).click();
  await expect(adminPage.getByText('Supplier published.')).toBeVisible();

  // Traveler finds the published supplier and sends an enquiry.
  await signIn(page, E2E_TRAVELER_EMAIL, E2E_PASSWORD);
  await page.goto('/partners');
  await page.getByLabel('Search partners').fill(supplierName);
  await expect(page.getByText(supplierName)).toBeVisible();
  const card = page.locator('.partner-card, article', { has: page.getByText(supplierName) }).first();
  await card.getByRole('button', { name: /Send enquiry/ }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(`Send an enquiry to ${supplierName}`)).toBeVisible();
  await dialog.getByLabel('Start date').fill('2026-08-01');
  await dialog.getByLabel('End date').fill('2026-08-06');
  await dialog.getByLabel(/What do you need from this supplier/).fill('A 4-day river rafting trip for 2 people.');
  await dialog.getByRole('button', { name: 'Send enquiry' }).click();

  await expect(dialog.getByText(/^Enquiry sent — reference EQ-/)).toBeVisible();
  await expect(dialog.getByText(/not a confirmed booking/i)).toBeVisible();
  const refText = await dialog.getByText(/^Enquiry sent — reference EQ-/).textContent();
  const enquiryNumber = refText.match(/EQ-\S+/)[0];
  await dialog.getByRole('button', { name: /close/i }).click().catch(() => {});

  // Traveler sees it in "My supplier enquiries".
  await page.goto('/account');
  const enquiriesPanel = page.locator('.panel', { has: page.getByRole('heading', { name: 'My supplier enquiries' }) });
  await expect(enquiriesPanel.getByText(enquiryNumber)).toBeVisible();
  await expect(enquiriesPanel.getByText('Pending')).toBeVisible();

  // Admin sees it and acknowledges it with a customer-visible message.
  await adminPage.goto('/admin/supplier-enquiries');
  await adminPage.getByPlaceholder(/Search by reference/).fill(enquiryNumber);
  await expect(adminPage.getByText(enquiryNumber)).toBeVisible();
  await adminPage.getByRole('link', { name: `View ${enquiryNumber}` }).click();
  await adminPage.waitForURL(/\/admin\/supplier-enquiries\/[a-f0-9]{24}$/);

  await adminPage.getByLabel('New status').selectOption('acknowledged');
  await adminPage.getByLabel('Customer-visible message').fill('We are reviewing your enquiry and will be in touch.');
  await adminPage.getByRole('button', { name: 'Update status' }).click();
  await expect(adminPage.getByText('Status updated.')).toBeVisible();

  // There is never a "Confirmed" option anywhere in this admin workflow.
  await expect(adminPage.getByRole('option', { name: 'Confirmed' })).toHaveCount(0);

  // Traveler sees the status change reflected.
  await page.goto('/account');
  const enquiriesPanel2 = page.locator('.panel', { has: page.getByRole('heading', { name: 'My supplier enquiries' }) });
  await enquiriesPanel2.getByRole('button', { name: 'View' }).first().click();
  const travelerDialog = page.getByRole('dialog');
  await expect(travelerDialog.getByText('We are reviewing your enquiry and will be in touch.')).toBeVisible();
  await expect(travelerDialog.getByRole('definition').filter({ hasText: 'Acknowledged' })).toBeVisible();

  // The admin API still requires a real admin session — `page` is signed
  // in as the traveler here, so a real but non-admin session gets 403.
  const asTravelerSession = await page.request.get(`${BACKEND}/admin/supplier-enquiries`);
  expect(asTravelerSession.status()).toBe(403);

  await adminPage.close();
});

test('a non-admin cannot reach the admin supplier-enquiry API, and a draft supplier cannot be enquired about', async ({ page, browser }) => {
  const supplierName = uniqueSupplierName('Draft Only Tours');

  const adminPage = await browser.newPage();
  await signIn(adminPage, E2E_ADMIN_EMAIL, E2E_PASSWORD);
  await adminPage.goto('/admin/suppliers/new');
  await adminPage.getByLabel('Canonical name').fill(supplierName);
  await adminPage.getByRole('button', { name: 'Create supplier' }).click();
  await adminPage.waitForURL(/\/admin\/suppliers\/[a-f0-9]{24}$/);
  const supplierId = adminPage.url().split('/').pop();

  await signIn(page, E2E_TRAVELER_EMAIL, E2E_PASSWORD);

  // A direct API attempt against the still-draft supplier is rejected —
  // the public endpoint never confirms a draft record's existence, so the
  // enquiry create path 404s the same way.
  const csrfRes = await page.request.get(`${BACKEND}/auth/csrf-token`);
  const { data: { csrfToken } } = await csrfRes.json();
  const res = await page.request.post(`${BACKEND}/supplier-enquiries`, {
    headers: { 'x-csrf-token': csrfToken },
    data: {
      supplierId, startDate: '2026-08-01', endDate: '2026-08-06',
      travelerCount: 2, preferredContactMethod: 'email', serviceRequirements: 'Testing.',
    },
  });
  expect(res.status()).toBe(404);

  // `page` is now signed in as the traveler (page.request shares the
  // browser context's cookies) — a real but non-admin session is rejected
  // with 403, never the 401 an anonymous caller would get.
  const asTraveler = await page.request.get(`${BACKEND}/admin/supplier-enquiries`);
  expect(asTraveler.status()).toBe(403);

  // A genuinely anonymous request (fresh context, no cookies) gets 401.
  const anonContext = await browser.newContext();
  const anonRes = await anonContext.request.get(`${BACKEND}/admin/supplier-enquiries`);
  expect(anonRes.status()).toBe(401);
  await anonContext.close();

  await adminPage.close();
});
