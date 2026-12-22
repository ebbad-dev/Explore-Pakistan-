import { test, expect } from '@playwright/test';
import { signIn, E2E_ADMIN_EMAIL, E2E_PASSWORD } from './helpers.js';

test('editor creates, edits, publishes and withdraws a live public story', async ({ page, browser, baseURL }) => {
  const title = 'Editorial workflow ' + Date.now();
  const slug = title.toLowerCase().replaceAll(' ', '-');
  const publicContext = await browser.newContext({ baseURL });
  await publicContext.route('**/*', route => {
    const url = new URL(route.request().url());
    return ['localhost', '127.0.0.1'].includes(url.hostname) ? route.continue() : route.abort();
  });
  const visitor = await publicContext.newPage();
  try {
    await signIn(page, E2E_ADMIN_EMAIL, E2E_PASSWORD);
    await page.goto('/admin/stories/new');
    await page.getByRole('textbox',{name:'Slug',exact:true}).fill(slug);
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Category').selectOption('food');
    await page.getByLabel('Related destination slugs').fill('hunza');
    await page.getByLabel('Dek / standfirst').fill('Live editorial summary');
    await page.getByLabel('Section 1 heading').fill('First section');
    await page.getByRole('textbox',{name:'Body',exact:true}).fill('Original story content');
    await page.getByLabel('Featured').check();
    await page.getByLabel('Published', {exact:true}).uncheck();
    await page.getByRole('button',{name:'Save story'}).click();
    await expect(page).toHaveURL(/\/admin\/stories$/);
    await visitor.goto('/stories/' + slug);
    await expect(visitor.getByRole('heading',{name:/this trail doesn.t lead anywhere/i})).toBeVisible();
    await page.getByPlaceholder(/Search by title/).fill(title);
    await page.getByRole('link',{name:'Edit '+title}).click();
    await page.getByRole('textbox',{name:'Body',exact:true}).fill('Updated story content from the database.');
    await page.getByLabel('Published',{exact:true}).check();
    await page.getByRole('button',{name:'Save story'}).click();
    await expect(page).toHaveURL(/\/admin\/stories$/);
    await visitor.goto('/stories');
    await visitor.getByRole('link',{name:title,exact:true}).click();
    await expect(visitor.getByRole('heading',{name:title,level:1})).toBeVisible();
    await expect(visitor.getByText('Updated story content from the database.')).toBeVisible();
    await expect(visitor.locator('link[rel=canonical]')).toHaveAttribute('href',new RegExp('/stories/'+slug+'$'));
    await visitor.goto('/');
    await expect(visitor.getByRole('link',{name:title,exact:true})).toBeVisible();
    await page.getByPlaceholder(/Search by title/).fill(title);
    await page.getByRole('row').filter({hasText:title}).getByRole('button',{name:'Unpublish',exact:true}).click();
    await expect(page.getByRole('row').filter({hasText:title}).getByRole('button',{name:'Publish',exact:true})).toBeVisible();
    await visitor.goto('/stories/'+slug);
    await expect(visitor.getByRole('heading',{name:/this trail doesn.t lead anywhere/i})).toBeVisible();
    await expect(visitor.locator('meta[name=robots]')).toHaveAttribute('content','noindex');
    await visitor.goto('/stories');
    await expect(visitor.getByRole('heading',{name:'Heritage, food, festivals and the open road',exact:true})).toBeVisible();
    await expect(visitor.getByRole('link',{name:title,exact:true})).toHaveCount(0);
  } finally { await publicContext.close(); }
});
