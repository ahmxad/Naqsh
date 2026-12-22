import { defineConfig } from 'vitest/config';

// One project per test layer so CI and local runs can pick layers (see PLAN.md → Testing strategy).
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['tests/unit/**/*.test.ts'] } },
      { test: { name: 'integration', include: ['tests/integration/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 60_000 } },
      { test: { name: 'privacy', include: ['tests/privacy/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 60_000 } },
      // Needs `npm run build` first.
      { test: { name: 'build', include: ['tests/build/**/*.test.ts'] } },
      // Against the live site (site.url); run by .github/workflows/smoke.yml after a deploy.
      { test: { name: 'smoke', include: ['tests/smoke/**/*.test.ts'], testTimeout: 30_000, retry: 2 } },
    ],
  },
});
