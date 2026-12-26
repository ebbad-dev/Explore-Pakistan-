// A small, focused Playwright config for the real-browser map smoke tests in e2e/.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  // Serialized on purpose: each test drives a real Google Maps session and a shared local backend with its own request-rate
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'off',
    video: 'off',
    // Screenshots are captured explicitly by the tests themselves, not via Playwright's own failure-screenshot mechanism.
    screenshot: 'off',
    // Headless Chromium has no real GPU, so Google's vector-map WebGL renderer can legitimately refuse vector rendering there
    headless: false,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  // Assumes the Vite dev server are already running — this suite only drives the browser
});
