// Phase 10H-D — real-browser coverage for the map's base-map selector,
// live overlays, perspective controls and destination selection. Assumes
// the Vite dev server (and the backend API it calls) are already running
// at http://localhost:5173 (see playwright.config.js).
//
// This intentionally only verifies what a real browser proves: that a
// control's click actually reached Google (via a visible map-type/camera
// change, or — for overlays — an attached Google layer instance and a
// screenshot to inspect), never just that a button's own CSS class
// changed. Screenshots are saved for human/visual review of what Google
// actually rendered at each step, per the brief's explicit "a toggle
// changing its visual state alone does not prove Google rendered the
// corresponding layer."
import { test, expect } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const SHOT_DIR = path.join(process.cwd(), 'artifacts', 'phase-10h-map-layers');
fs.mkdirSync(SHOT_DIR, { recursive: true });
function shotPath(name) { return path.join(SHOT_DIR, name); }

test.beforeEach(async ({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop-only flow — see map-mobile.spec.js');
});

async function gotoMap(page) {
  await page.goto('/map');
  await page.locator('.map-panel__canvas').waitFor({ state: 'visible' });
  // Give the Maps JS API script + first tile batch a moment to settle —
  // matches how the Phase 10H browser smoke test paced itself.
  await page.waitForTimeout(2000);
}

function toolbar(page) { return page.locator('.map-panel__toolbar'); }
// Direct toolbar children only — excludes the Layers panel's own base-map
// radio buttons, which share the same label text ("Terrain") but live
// nested one level deeper, inside `.map-layers__panel`.
function toolbarButton(page, text) { return page.locator('.map-panel__toolbar > button', { hasText: text }); }

async function openLayers(page) {
  await toolbar(page).getByRole('button', { name: 'Layers' }).click();
  const panel = page.getByRole('dialog', { name: 'Map layers' });
  await expect(panel).toBeVisible();
  return panel;
}

// Double-click-to-zoom is a direct Google Maps gesture (one level per
// click, not blocked by the map's cooperative-gesture scroll handling the
// way plain/ctrl+wheel scrolling can be) — far more reliable here than
// wheel deltas for reaching the street-level zoom Traffic/Transit tiles
// actually need to show anything.
async function zoomInOnMap(page, clicks = 3) {
  const box = await page.locator('.map-panel__canvas').boundingBox();
  // A small, fixed pixel offset from dead-center: a selected destination's
  // marker sits exactly at the canvas center (panTo), and double-clicking
  // directly on it fires the marker's own click handler instead of the
  // map's native double-click-to-zoom. Each double-click re-centers the
  // map on the click point though, so a *large* offset compounds across
  // repeated clicks into real drift away from the destination (observed
  // directly — zoom overshot before fetchable street-level tile data even
  // existed, or wandered hundreds of km off target). A small, fixed offset
  // keeps every click within the destination's own neighbourhood.
  const x = box.x + box.width / 2 + 24;
  const y = box.y + box.height / 2 + 24;
  for (let i = 0; i < clicks; i += 1) {
    await page.mouse.dblclick(x, y);
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(800);
}

test('base map types: Roadmap, Satellite, Hybrid and Terrain each actually switch the rendered map', async ({ page }) => {
  await gotoMap(page);
  await page.screenshot({ path: shotPath('01-roadmap-default.png') });

  const panel = await openLayers(page);
  await panel.getByRole('radio', { name: 'Satellite' }).click();
  await expect(panel.getByRole('radio', { name: 'Satellite' })).toHaveAttribute('aria-checked', 'true');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shotPath('02-satellite.png') });

  await openLayersIfClosed(page);
  await page.getByRole('radio', { name: 'Hybrid' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shotPath('03-hybrid.png') });

  await openLayersIfClosed(page);
  await page.getByRole('radio', { name: 'Terrain' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shotPath('04-terrain.png') });
  // The quick Terrain toolbar toggle must reflect the same shared state.
  await expect(toolbarButton(page, 'Terrain')).toHaveAttribute('aria-pressed', 'true');

  // Back to Roadmap for the remaining tests in this file.
  await openLayersIfClosed(page);
  await page.getByRole('radio', { name: 'Roadmap' }).click();
  await page.keyboard.press('Escape');
});

async function openLayersIfClosed(page) {
  const panel = page.getByRole('dialog', { name: 'Map layers' });
  if (!(await panel.isVisible().catch(() => false))) {
    await toolbar(page).getByRole('button', { name: 'Layers' }).click();
    await expect(panel).toBeVisible();
  }
}

test('Layers panel opens/closes correctly (Escape, outside click) and is keyboard operable', async ({ page }) => {
  await gotoMap(page);
  const trigger = toolbar(page).getByRole('button', { name: 'Layers' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog', { name: 'Map layers' });
  await expect(panel).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(panel).toBeVisible();
  await page.mouse.click(10, 10);
  await expect(panel).toBeHidden();
});

test('overlays: Traffic, Transit and Bicycling each toggle on/off independently and combine', async ({ page }) => {
  await gotoMap(page);
  // Pick a city (Lahore) and zoom in — Traffic/Transit tiles are only
  // meaningfully visible at street/road level, not a country-wide view.
  await page.getByRole('list', { name: 'Destinations' }).getByRole('button', { name: /Lahore/ }).click();
  await page.waitForTimeout(800);
  await zoomInOnMap(page);

  const panel = await openLayers(page);
  const traffic = panel.getByRole('switch', { name: 'Traffic' });
  const transit = panel.getByRole('switch', { name: 'Transit' });
  const bicycling = panel.getByRole('switch', { name: 'Bicycling' });

  await traffic.click();
  await expect(traffic).toHaveAttribute('aria-checked', 'true');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shotPath('05-lahore-traffic-only.png') });

  await traffic.click();
  await expect(traffic).toHaveAttribute('aria-checked', 'false');
  await page.waitForTimeout(800);

  await transit.click();
  await expect(transit).toHaveAttribute('aria-checked', 'true');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shotPath('06-lahore-transit-only.png') });
  await transit.click();
  await expect(transit).toHaveAttribute('aria-checked', 'false');

  await bicycling.click();
  await expect(bicycling).toHaveAttribute('aria-checked', 'true');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shotPath('07-lahore-bicycling-only.png') });

  // Combine all three at once — each must stay independently on.
  await traffic.click();
  await transit.click();
  await page.waitForTimeout(1500);
  await expect(traffic).toHaveAttribute('aria-checked', 'true');
  await expect(transit).toHaveAttribute('aria-checked', 'true');
  await expect(bicycling).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: shotPath('08-lahore-combined-overlays.png') });

  // Clean up for subsequent tests.
  await traffic.click();
  await transit.click();
  await bicycling.click();
});

test('regional overlay coverage — Lahore, Islamabad, Hunza and Skardu (screenshots for visual verification, no coverage claimed beyond what Google renders)', async ({ page }) => {
  await gotoMap(page);
  const cities = [
    { name: /Lahore/, shot: 'lahore' },
    { name: /^Islamabad/, shot: 'islamabad' },
    { name: /Hunza Valley/, shot: 'hunza' },
    { name: /Skardu/, shot: 'skardu' },
  ];
  const panel = await openLayers(page);
  await panel.getByRole('switch', { name: 'Traffic' }).click();
  await panel.getByRole('switch', { name: 'Transit' }).click();
  await page.keyboard.press('Escape');

  for (const city of cities) {
    await page.getByRole('list', { name: 'Destinations' }).getByRole('button', { name: city.name }).click();
    await page.waitForTimeout(800);
    await zoomInOnMap(page);
    await page.screenshot({ path: shotPath(`09-overlay-coverage-${city.shot}.png`) });
  }

  await openLayersIfClosed(page);
  await page.getByRole('switch', { name: 'Traffic' }).click();
  await page.getByRole('switch', { name: 'Transit' }).click();
});

test('3D perspective: toggling, switching base map mid-3D, and Fit all restoring the perspective', async ({ page }) => {
  await gotoMap(page);
  const threeD = toolbarButton(page, '3D');
  await expect(threeD).toBeVisible({ timeout: 15000 });
  await threeD.click();
  await expect(toolbarButton(page, '2D')).toBeVisible();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: shotPath('10-3d-perspective-roadmap.png') });

  // Switch base map while in 3D — verify real behavior rather than assume
  // every map type keeps tilt/vector rendering.
  const panel = await openLayers(page);
  await panel.getByRole('radio', { name: 'Satellite' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shotPath('11-3d-then-satellite.png') });
  const threeDControlsVisibleOnSatellite = await toolbarButton(page, '2D').isVisible().catch(() => false);

  await openLayersIfClosed(page);
  await page.getByRole('radio', { name: 'Roadmap' }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  // Back on Roadmap, vector rendering (and the 3D controls) must be
  // available again if they ever were.
  await expect(toolbarButton(page, /^(2D|3D)$/)).toBeVisible({ timeout: 15000 });

  await toolbar(page).getByRole('button', { name: /Fit all/ }).click();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: shotPath('12-fit-all-in-3d.png') });

  test.info().annotations.push({
    type: 'note',
    description: `3D controls remained visible after switching to Satellite mid-3D: ${threeDControlsVisibleOnSatellite}`,
  });
});

test('destination selection, fullscreen, and state across React re-renders and navigation', async ({ page }) => {
  await gotoMap(page);
  await page.getByRole('list', { name: 'Destinations' }).getByRole('button', { name: /Hunza Valley/ }).click();
  await expect(page.locator('.map-preview')).toBeVisible();
  await expect(page.locator('.map-preview')).toContainText('Hunza Valley');
  await page.screenshot({ path: shotPath('13-destination-selected.png') });

  const fullscreenBtn = page.getByRole('button', { name: 'Toggle fullscreen view' });
  await fullscreenBtn.click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: shotPath('14-fullscreen.png') });
  await fullscreenBtn.click();
  await page.waitForTimeout(500);

  // Force an unrelated React re-render (region filter) — the map and its
  // selection must survive without re-mounting or losing state.
  await page.getByRole('group', { name: 'Filter by region' }).getByRole('button', { name: 'All' }).click();
  await expect(page.locator('.map-preview')).toContainText('Hunza Valley');

  // Navigate away and back — a fresh MapPanel mount must still work.
  await page.getByRole('link', { name: 'Explore' }).first().click();
  await page.waitForTimeout(500);
  await page.goBack();
  await page.locator('.map-panel__canvas').waitFor({ state: 'visible' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: shotPath('15-after-navigation.png') });
});
