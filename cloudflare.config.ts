import { bindings, defineConfig } from 'cf/config';

// Worker name and bindings. Secrets go in .dev.vars locally / Cloudflare secrets in production, never here.
export default defineConfig(() => ({
  worker: {
    name: 'naqsh',
    compatibilityDate: '2026-12-16',
    // Public pages are static assets; unknown paths get the prerendered 404.html with a 404 status.
    // Phase 6: on-demand /admin and /api routes will need `runWorkerFirst` for those paths, since
    // with this setting unmatched requests are answered by the assets layer, not the Worker.
    assets: { notFoundHandling: '404-page' },
    env: {
      DB: bindings.d1({ name: 'naqsh', id: '5f0c7a3e-2b1d-4c8e-9a6f-1d2e3f4a5b6c' }),
    },
  },
}));
