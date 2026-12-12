// Phase 10H-D — a small, focused Playwright config for the real-browser
// map smoke tests in e2e/. Deliberately separate from Vitest (unit/
// component tests stay in src/*.test.jsx and keep using Vitest/jsdom —
// this never replaces them, it covers what jsdom can't: real Google Maps
// tile/network behavior and real viewport rendering.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  // Serialized on purpose: each test drives a real Google Maps session
  // (real network, real tile/script loading) and a shared local backend
  // with its own request-rate limit — concurrent workers were observed to
  // cause resource contention and flaky timeouts, not genuine bugs.
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'off',
    video: 'off',
    // Screenshots are captured explicitly by the tests themselves (saved
    // under artifacts/phase-10h-map-layers/), not via Playwright's own
    // failure-screenshot mechanism.
    screenshot: 'off',
    // Headless Chromium has no real GPU, so Google's vector-map WebGL
    // renderer can legitimately (and correctly, per its own documented
    // fallback) refuse vector rendering there — observed directly in this
    // suite. Headed Chromium gets real GPU-backed WebGL, matching the
    // Phase 10H browser smoke test's successful vector confirmation, so
    // the 3D-perspective test actually exercises 3D rather than the
    // raster-fallback path it's also required to handle correctly.
    headless: false,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  // Assumes the Vite dev server (and the backend API it calls) are already
  // running — this suite only drives the browser, it never starts or
  // stops local dev services itself.
});
