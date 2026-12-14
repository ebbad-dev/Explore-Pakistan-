import { test, expect } from '@playwright/test';
import { PORTS } from './processRegistry.js';
import { signIn, E2E_ADMIN_EMAIL, E2E_TRAVELER_EMAIL, E2E_PASSWORD } from './helpers.js';

const BACKEND = `http://localhost:${PORTS.backend}/api/v1`;

// Phase 13 — the full real membership lifecycle through the actual
// frontend, backend and database: a traveler starts a genuine checkout,
// the payment provider (the mock provider only — never a real gateway in
// this suite) confirms it via its webhook, the traveler's membership
// activates, an admin sees the real Membership/Payment records, and
// recording a refund reverts the membership. Nothing here simulates a
// successful *real* payment; the mock provider only ever reports outcomes
// a test explicitly asks it to (see mockProvider.js).
test('a traveler pays for Trailblazer, the webhook activates it, and an admin can see and refund the payment', async ({ page, browser }) => {
  await signIn(page, E2E_TRAVELER_EMAIL, E2E_PASSWORD);

  await page.goto('/membership');
  // Starting state is genuinely Explorer — never an optimistic guess.
  const explorerCard = page.locator('.plan-card', { has: page.getByRole('heading', { name: 'Explorer' }) });
  await expect(explorerCard.getByText('Your plan')).toBeVisible();

  await page.getByRole('button', { name: /Choose Trailblazer/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Upgrade to Trailblazer')).toBeVisible();

  // The mock provider's checkout URL doesn't really exist on the network;
  // stub it so the browser's real navigation away from the SPA resolves
  // instead of hard-failing, exactly as a real provider's hosted checkout
  // page would.
  await page.route('https://mock-payments.invalid/**', (route) => route.fulfill({
    status: 200, contentType: 'text/html', body: '<html><body>Mock provider checkout page</body></html>',
  }));

  // Read the checkout response body inside the route handler itself,
  // rather than via page.waitForResponse — the browser's real navigation
  // away (to the stubbed checkoutUrl) can evict the response's body from
  // Playwright's reach before an `await` after the click gets to it.
  let checkoutData;
  await page.route('**/api/v1/memberships/checkout', async (route) => {
    const response = await route.fetch();
    ({ data: checkoutData } = await response.json());
    await route.fulfill({ response });
  });
  await dialog.getByRole('button', { name: /Pay/ }).click();
  await expect.poll(() => checkoutData).toBeTruthy();
  expect(checkoutData.checkoutUrl).toMatch(/^https:\/\/mock-payments\.invalid\//);
  const { paymentId } = checkoutData;

  // Read the payment back (as the signed-in traveler) to get its own
  // order reference — the one the provider's webhook actually keys on,
  // distinct from the provider's own session id embedded in checkoutUrl.
  const paymentRes = await page.request.get(`${BACKEND}/memberships/payments/${paymentId}`);
  const { data: paymentBefore } = await paymentRes.json();
  expect(paymentBefore.status).toBe('pending');

  // Simulate the payment provider's own server-to-server webhook call —
  // never something the frontend triggers itself.
  const webhookRes = await page.request.post(`${BACKEND}/memberships/webhook/mock`, {
    data: { orderRef: paymentBefore.orderRef, outcome: 'success' },
  });
  expect(webhookRes.status()).toBe(200);

  // Back on the real app, at the same return URL the provider would have
  // redirected to, the page asks the server what actually happened.
  await page.goto(`/membership?checkout=return&paymentId=${paymentId}`);
  await expect(page.getByText(/Payment received/)).toBeVisible();
  const trailblazerCard = page.locator('.plan-card', { has: page.getByRole('heading', { name: 'Trailblazer' }) });
  await expect(trailblazerCard.getByText('Your plan')).toBeVisible();

  await page.goto('/account');
  await expect(page.getByText(/Active until/)).toBeVisible();

  // An admin sees the real Membership and Payment records — never a
  // client-local guess — and can record that a refund actually happened.
  const adminPage = await browser.newPage();
  await signIn(adminPage, E2E_ADMIN_EMAIL, E2E_PASSWORD);

  await adminPage.goto('/admin/memberships');
  const membershipRow = adminPage.locator('tr', { has: adminPage.getByText(E2E_TRAVELER_EMAIL) });
  await expect(membershipRow).toBeVisible();
  await expect(membershipRow.getByText('Trailblazer')).toBeVisible();
  await expect(membershipRow.getByText('Active')).toBeVisible();

  await adminPage.goto('/admin/payments');
  await adminPage.getByPlaceholder(/Search by order reference/).fill(paymentBefore.orderRef);
  await expect(adminPage.getByText(paymentBefore.orderRef)).toBeVisible();
  await adminPage.getByText(paymentBefore.orderRef).click();
  await adminPage.waitForURL(/\/admin\/payments\/[a-f0-9]{24}$/);

  await expect(adminPage.getByText(/never contacts/)).toBeVisible();
  await adminPage.getByLabel(/How\/where this refund was actually issued/).fill('Refunded via mock provider dashboard for this E2E run.');
  await adminPage.getByRole('button', { name: 'Record refund' }).click();
  await expect(adminPage.getByText(/Refund recorded/)).toBeVisible();

  // The traveler's membership immediately reverts — no proration, no
  // partial credit, exactly as membership.service.js documents.
  await page.goto('/membership');
  const explorerCardAfterRefund = page.locator('.plan-card', { has: page.getByRole('heading', { name: 'Explorer' }) });
  await expect(explorerCardAfterRefund.getByText('Your plan')).toBeVisible();

  await adminPage.close();
});

test('checkout requires a real signed-in session and rejects the free Explorer plan', async ({ page }) => {
  const anonRes = await page.request.post(`${BACKEND}/memberships/checkout`, { data: { planId: 'plus' } });
  expect(anonRes.status()).toBe(401);

  await signIn(page, E2E_TRAVELER_EMAIL, E2E_PASSWORD);
  const csrfRes = await page.request.get(`${BACKEND}/auth/csrf-token`);
  const { data: { csrfToken } } = await csrfRes.json();
  const res = await page.request.post(`${BACKEND}/memberships/checkout`, {
    headers: { 'x-csrf-token': csrfToken },
    data: { planId: 'explorer' },
  });
  expect(res.status()).toBe(400);
});
