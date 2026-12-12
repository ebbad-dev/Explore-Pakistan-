// Phase 10H-D — mobile-viewport checks for the Layers panel: no
// horizontal overflow, touch-friendly control sizing, and the map/markers
// staying visible and usable alongside the panel.
import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const SHOT_DIR = path.join(process.cwd(), 'artifacts', 'phase-10h-map-layers');
fs.mkdirSync(SHOT_DIR, { recursive: true });

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile-chromium', 'mobile-only flow — see map-layers.spec.js');
});

test('mobile: Layers panel opens with no horizontal overflow and touch-sized controls', async ({ page }) => {
  await page.goto('/map');
  await page.locator('.map-panel__canvas').waitFor({ state: 'visible' });
  await page.waitForTimeout(2000);

  // Mobile view defaults to the list; switch to the map view.
  const mapToggle = page.getByRole('button', { name: /^Map$/ });
  if (await mapToggle.isVisible().catch(() => false)) await mapToggle.click();

  await page.screenshot({ path: path.join(SHOT_DIR, '16-mobile-map-default.png') });

  const toolbarEl = page.locator('.map-panel__toolbar');
  await toolbarEl.getByRole('button', { name: 'Layers' }).click();
  const panel = page.getByRole('dialog', { name: 'Map layers' });
  await expect(panel).toBeVisible();
  await page.screenshot({ path: path.join(SHOT_DIR, '17-mobile-layers-open.png') });

  const viewportWidth = page.viewportSize().width;
  const panelBox = await panel.boundingBox();
  expect(panelBox.x).toBeGreaterThanOrEqual(0);
  expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(viewportWidth + 1);

  // Touch-target sizing: every base-map option and overlay switch should
  // be at least ~40px tall on a phone-width viewport.
  const optionBoxes = await panel.getByRole('radio').all();
  for (const opt of optionBoxes) {
    const box = await opt.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(36);
  }
  const switchBoxes = await panel.getByRole('switch').all();
  for (const sw of switchBoxes) {
    const box = await sw.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(36);
  }

  await panel.getByRole('radio', { name: 'Terrain' }).click();
  await page.waitForTimeout(1200);
  await page.keyboard.press('Escape');
  // The map canvas and at least one destination marker/control must still
  // be reachable after closing the panel — nothing left permanently
  // hidden behind it.
  await expect(page.locator('.map-panel__canvas')).toBeVisible();
  await expect(toolbarEl.getByRole('button', { name: /Fit all/ })).toBeVisible();
  await page.screenshot({ path: path.join(SHOT_DIR, '18-mobile-terrain-selected.png') });
});
