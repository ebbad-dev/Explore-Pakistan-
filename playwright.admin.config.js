// Phase 11C — a separate Playwright config for the admin supplier-workflow
// E2E suite, deliberately apart from playwright.config.js (the Phase 10H
// map smoke tests, which assume a developer's own dev server is already
// running). This suite is fully self-contained: globalSetup.js brings up
// an isolated ephemeral MongoDB plus real backend and frontend instances
// of its own (on ports distinct from the normal dev defaults), and
// globalTeardown.js tears them all down again. No Render/cloud-host
// verification happens here — that is explicitly out of scope for Phase
// 11C and belongs to the separate deployment phase.
import { defineConfig, devices } from '@playwright/test';
import { PORTS } from './e2e/admin/processRegistry.js';

export default defineConfig({
  testDir: './e2e/admin',
  testMatch: /.*\.spec\.js/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  globalSetup: './e2e/admin/globalSetup.js',
  globalTeardown: './e2e/admin/globalTeardown.js',
  use: {
    baseURL: `http://localhost:${PORTS.frontend}`,
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    headless: true,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
  ],
});
