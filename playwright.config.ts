import { defineConfig, devices } from '@playwright/test';
import { ADMIN_STATE, testSecrets } from './tests/helpers/auth';

// Not 4321: that is `astro dev`'s port, and reuseExistingServer would then test the dev server instead of the build.
const port = 4322;
// Admin journeys run against a dev server on its own throwaway seeded database: dev also renders public pages
// on demand, so a publish shows at once. Sign-in on the production build is covered in tests/e2e/auth.spec.ts.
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
    // Not the admin project: its files rely on test order (astro dev caches which articles exist).
    { name: 'chromium', fullyParallel: true, use: chromium },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'], channel: 'chromium' } },
    { name: 'mobile-webkit', use: devices['iPhone 15'] },
    // Baselines are Linux-only and generated in CI (nightly workflow, update-snapshots input).
    { name: 'visual', testDir: 'tests/visual', use: chromium },
    { name: 'admin-setup', testDir: 'tests/e2e-admin', testMatch: /.*\.setup\.ts/, use: { ...chromium, baseURL: `http://127.0.0.1:${adminPort}` } },
    { name: 'admin', testDir: 'tests/e2e-admin', dependencies: ['admin-setup'], use: { ...chromium, baseURL: `http://127.0.0.1:${adminPort}`, storageState: ADMIN_STATE } },
  ],
  webServer: [
    {
      // --ignore-lock keeps `astro preview` in the foreground so Playwright owns and stops it.
      command: `npx astro preview --port ${port} --host 127.0.0.1 --ignore-lock`,
      // The database it was built from, not the developer's own.
      env: { NAQSH_D1_STATE: '.cloudflare/seed-state', ...testSecrets },
      url: `http://127.0.0.1:${port}`,
      reuseExistingServer: !isCI,
      timeout: 60_000,
    },
    {
      // Never reused: every run starts from a fresh seed, so the journeys can't collide with earlier data.
      command: `npm run db:reset:local && npx astro dev --port ${adminPort} --host 127.0.0.1 --ignore-lock`,
      env: { NAQSH_D1_STATE: adminState, ...testSecrets },
      url: `http://127.0.0.1:${adminPort}/admin/login/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
