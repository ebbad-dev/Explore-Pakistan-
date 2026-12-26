// A separate Playwright config for the admin supplier-workflow E2E suite, deliberately apart from playwright.config.js.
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
