import { defineConfig, devices } from '@playwright/test';

// Not 4321: that is `astro dev`'s port, and reuseExistingServer would then test the dev server instead of the build.
const port = 4322;
// The dashboard exists only under `astro dev` until Phase 7, so admin journeys run against a dev server
// on its own throwaway seeded database (dev also renders public pages on demand, so a publish shows at once).
const adminPort = 4323;
const adminState = '.cloudflare/e2e-admin-state';
const isCI = !!process.env.CI;

// channel 'chromium' = full Chromium in new headless mode, so the separate headless-shell download isn't needed.
const chromium = { ...devices['Desktop Chrome'], channel: 'chromium' };

// Runs against the production build (`npm run build:seed` first).
// `npm run test:e2e` runs Chromium only; the nightly workflow runs the other projects (PLAN.md → Testing strategy).
export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['list']] : 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  expect: { toHaveScreenshot: { animations: 'disabled', maxDiffPixelRatio: 0.001 } },
  projects: [
    { name: 'chromium', use: chromium },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'], channel: 'chromium' } },
    { name: 'mobile-webkit', use: devices['iPhone 15'] },
    // Baselines are Linux-only and generated in CI (nightly workflow, update-snapshots input).
    { name: 'visual', testDir: 'tests/visual', use: chromium },
    { name: 'admin', testDir: 'tests/e2e-admin', use: { ...chromium, baseURL: `http://127.0.0.1:${adminPort}` } },
  ],
  webServer: [
    {
      // --ignore-lock keeps `astro preview` in the foreground so Playwright owns and stops it.
      command: `npx astro preview --port ${port} --host 127.0.0.1 --ignore-lock`,
      url: `http://127.0.0.1:${port}`,
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
    {
      // Never reused: every run starts from a fresh seed, so the journeys can't collide with earlier data.
      command: `npm run db:reset:local && npx astro dev --port ${adminPort} --host 127.0.0.1 --ignore-lock`,
      env: { NAQSH_D1_STATE: adminState },
      url: `http://127.0.0.1:${adminPort}/admin/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
