import { defineConfig, devices } from '@playwright/test';

const port = 4321;
const isCI = !!process.env.CI;

// Runs against the production build (`npm run build` first). Cross-browser projects join in Phase 5.
export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['list']] : 'list',
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  // channel 'chromium' = full Chromium in new headless mode, so the separate headless-shell download isn't needed.
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chromium' } }],
  webServer: {
    // --ignore-lock keeps `astro preview` in the foreground so Playwright owns and stops it.
    command: `npx astro preview --port ${port} --host 127.0.0.1 --ignore-lock`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !isCI,
    timeout: 60_000,
  },
});
