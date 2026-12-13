import { test, expect } from '@playwright/test';
import { PORTS } from './processRegistry.js';
import { signIn, E2E_ADMIN_EMAIL, E2E_PASSWORD, uniqueSupplierName } from './helpers.js';

const BACKEND = `http://localhost:${PORTS.backend}/api/v1`;

test.describe.configure({ mode: 'serial' }); // one shared admin session/supplier walked through its full lifecycle

let supplierName;
let adminPage;

// Playwright gives every test a fresh browser context by default, which
// would mean a fresh (signed-out) session cookie jar each time. This
// workflow is inherently one continuous admin session acting on one
// supplier record, so it deliberately opens a single page once and reuses
// it across the whole serial describe block below.
test.beforeAll(async ({ browser }) => {
  supplierName = uniqueSupplierName('Adventure Hunza Tours');
  adminPage = await browser.newPage();
  await signIn(adminPage, E2E_ADMIN_EMAIL, E2E_PASSWORD);
});

test.afterAll(async () => {
  await adminPage.close();
});

test.describe('Supplier admin workflow (real browser, real backend, isolated DB)', () => {
  test('admin creates a supplier as a research lead with honest defaults', async () => {
    await adminPage.goto('/admin/suppliers');
    // The page's own "Loading suppliers…" heading also matches a loose
    // name filter on "Suppliers" while the list is still fetching —
    // scope to an exact match on the real page title.
    await expect(adminPage.getByRole('heading', { name: 'Suppliers', exact: true })).toBeVisible();
    await adminPage.getByRole('link', { name: 'New supplier' }).click();

    await expect(adminPage.getByRole('heading', { name: 'New supplier' })).toBeVisible();
    await adminPage.getByLabel('Canonical name').fill(supplierName);
    await adminPage.getByRole('button', { name: 'Create supplier' }).click();

    await adminPage.waitForURL(/\/admin\/suppliers\/[a-f0-9]{24}$/);
    await expect(adminPage.getByRole('heading', { name: supplierName })).toBeVisible();

    // Every independent status starts honest, never pre-verified.
    const statusCard = adminPage.locator('.admin-card').filter({ hasText: 'Current status at a glance' });
    await expect(statusCard.getByText('Not independently verified')).toBeVisible(); // identity
    await expect(statusCard.getByText('Not checked')).toHaveCount(2); // government registration, licence
    await expect(statusCard.getByText('No agreement')).toBeVisible();
    await expect(statusCard.getByText('Draft')).toBeVisible();
    await expect(statusCard.getByText('No', { exact: true })).toBeVisible(); // not published

    // Cannot publish yet — moderation isn't approved.
    await expect(adminPage.getByRole('button', { name: 'Publish' })).toBeDisabled();
    await expect(adminPage.getByText(/cannot be published until moderation state is "Approved"/)).toBeVisible();
  });

  test('a client-side validation failure (empty required name) never reaches the server', async () => {
    await adminPage.goto('/admin/suppliers/new');
    await adminPage.getByLabel('Canonical name').fill('');
    await adminPage.getByRole('button', { name: 'Create supplier' }).click();
    // The browser's own required-field constraint blocks submission —
    // still on the create form, nothing was sent.
    await expect(adminPage).toHaveURL(/\/admin\/suppliers\/new$/);
  });

  test('editing core fields persists after a reload', async () => {
    await adminPage.goto('/admin/suppliers');
    await adminPage.getByLabel('Search suppliers by name').fill(supplierName);
    await adminPage.getByRole('link', { name: 'Open' }).click();

    await adminPage.getByLabel('Official website').fill('https://adventurehunza.example.invalid/');
    await adminPage.getByRole('button', { name: 'Save changes' }).click();
    await expect(adminPage.getByText('Supplier updated.')).toBeVisible();

    await adminPage.reload();
    await expect(adminPage.getByLabel('Official website')).toHaveValue('https://adventurehunza.example.invalid/');
  });

  test('attaching a PATO-style evidence record does not auto-promote government registration status', async () => {
    await adminPage.getByRole('button', { name: 'Create new' }).click();
    await adminPage.getByLabel('Source type').selectOption('recognized_association');
    await adminPage.getByLabel('Source name').fill('PATO members directory listing');
    await adminPage.getByLabel('Source URL').fill('https://www.pato.org.pk/members-directory/');
    await adminPage.getByRole('button', { name: 'Create and attach' }).click();

    await expect(adminPage.getByText('Evidence created and attached.')).toBeVisible();
    await expect(adminPage.getByText('PATO members directory listing')).toBeVisible();

    const statusCard = adminPage.locator('.admin-card').filter({ hasText: 'Current status at a glance' });
    await expect(statusCard.getByText('Not checked')).toHaveCount(2); // government registration, licence
    await expect(statusCard.getByText('Government record confirmed current')).toHaveCount(0);
  });

  test('attaching evidence by a non-existent id shows a clear error, never a false success', async () => {
    await adminPage.getByRole('button', { name: 'Attach existing' }).click();
    await adminPage.getByLabel('Evidence id').fill('507f1f77bcf86cd799439011');
    await adminPage.getByRole('button', { name: 'Attach', exact: true }).click();
    // Surfaces the real backend 404 message honestly, not a generic
    // catch-all string.
    await expect(adminPage.getByText('Source evidence not found.')).toBeVisible();
  });

  test('setting identity status to single_source_only reflects the real evidence, saved explicitly by the admin', async () => {
    await adminPage.getByLabel('Identity status').selectOption('single_source_only');
    await adminPage.getByRole('button', { name: 'Save changes' }).click();
    await expect(adminPage.getByText('Supplier updated.')).toBeVisible();

    const statusCard = adminPage.locator('.admin-card').filter({ hasText: 'Current status at a glance' });
    await expect(statusCard.getByText('Single source only')).toBeVisible();
  });

  test('approving moderation makes publishing possible, and publishing is reflected immediately', async () => {
    await adminPage.getByLabel('Moderation state').selectOption('approved');
    await adminPage.getByRole('button', { name: 'Save changes' }).click();
    await expect(adminPage.getByText('Supplier updated.')).toBeVisible();

    const publishBtn = adminPage.getByRole('button', { name: 'Publish' });
    await expect(publishBtn).toBeEnabled();
    await publishBtn.click();
    await expect(adminPage.getByText('Supplier published.')).toBeVisible();
    await expect(adminPage.getByRole('button', { name: 'Unpublish' })).toBeVisible();

    const statusCard = adminPage.locator('.admin-card').filter({ hasText: 'Current status at a glance' });
    await expect(statusCard.getByText('Yes', { exact: true })).toBeVisible();
  });

  test('a published supplier appears on the public endpoint (safely) but the admin API still requires auth', async ({ request }) => {
    // Uses the `request` fixture (a fresh, cookie-less context) rather
    // than adminPage.request, deliberately — this must be a genuinely
    // unauthenticated check, not one riding the admin's own session.
    // Phase 12 added a real public read path for exactly this case: once
    // approved and published, a supplier is meant to become publicly
    // visible — but only through the safe, internalNotes-free projection.
    const publicRes = await request.get(`${BACKEND}/suppliers`, { params: { q: supplierName } });
    expect(publicRes.ok()).toBeTruthy();
    const publicBody = await publicRes.json();
    const publicEntry = publicBody.data.items.find((it) => it.canonicalName === supplierName);
    expect(publicEntry).toBeTruthy();
    expect(publicEntry.internalNotes).toBeUndefined();
    expect(publicEntry.moderationState).toBeUndefined();
    expect(publicEntry.evidenceRefs).toBeUndefined();

    const unauthed = await request.get(`${BACKEND}/admin/suppliers`);
    expect(unauthed.status()).toBe(401);

    // The public site's own pages still never surface it directly (no
    // homepage/search integration exists yet — only the dedicated
    // /partners page and its API, checked above and in partners.spec.js).
    await adminPage.goto('/');
    await expect(adminPage.getByText(supplierName)).toHaveCount(0);
  });

  test('a stale UI session cannot publish past a server-side moderation change that happened out-of-band (real 409 surfaced honestly)', async () => {
    await adminPage.goto('/admin/suppliers');
    await adminPage.getByLabel('Search suppliers by name').fill(supplierName);
    await adminPage.getByRole('link', { name: 'Open' }).click();

    // Unpublish first so we can re-test the gate, then simulate a second
    // admin concurrently reverting moderation to "draft" via a direct API
    // call the open UI tab doesn't know about yet.
    await adminPage.getByRole('button', { name: 'Unpublish' }).click();
    await expect(adminPage.getByText('Supplier unpublished.')).toBeVisible();

    const url = adminPage.url();
    const supplierId = url.match(/suppliers\/([a-f0-9]{24})$/)[1];
    const csrfRes = await adminPage.request.get(`${BACKEND}/auth/csrf-token`);
    const { data: { csrfToken } } = await csrfRes.json();
    const revert = await adminPage.request.patch(`${BACKEND}/admin/suppliers/${supplierId}`, {
      headers: { 'x-csrf-token': csrfToken },
      data: { moderationState: 'draft' },
    });
    expect(revert.ok()).toBeTruthy();

    // The UI's own moderationState select still shows "Approved" (stale) —
    // clicking Publish must still fail honestly, not optimistically succeed.
    await adminPage.getByRole('button', { name: 'Publish' }).click();
    await expect(adminPage.getByText(/cannot be published until moderationState is "approved"/)).toBeVisible();
  });

  test('detaching the attached evidence removes it from the list without deleting the record', async () => {
    await adminPage.reload();
    await adminPage.getByRole('button', { name: /^Detach /, exact: false }).first().click();
    await expect(adminPage.getByText(/^Detach "/)).toBeVisible();
    await adminPage.getByRole('button', { name: 'Detach', exact: true }).click();
    await expect(adminPage.getByText('Evidence detached (the evidence record itself was not deleted).')).toBeVisible();
    await expect(adminPage.getByText('PATO members directory listing')).toHaveCount(0);
  });
});
