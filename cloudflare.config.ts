import { bindings, defineConfig } from 'cf/config';

// Worker name and bindings. Secrets go in .dev.vars locally / Cloudflare secrets in production, never here.
export default defineConfig(() => ({
  worker: {
    name: 'naqsh',
    compatibilityDate: '2026-12-16',
    // Public pages are static assets; unknown paths get the prerendered 404.html with a 404 status.
    // That answers unmatched paths in the assets layer, so on-demand routes must reach the Worker first
    // (keep in step with isAdminPath in src/config/routes.ts).
    assets: { notFoundHandling: '404-page', runWorkerFirst: ['/admin', '/admin/*'] },
    env: {
      DB: bindings.d1({ name: 'naqsh', id: '5f0c7a3e-2b1d-4c8e-9a6f-1d2e3f4a5b6c' }),
      // Media uploads commit images to this repo (ADR-003, src/server/github-media.ts).
      GITHUB_REPO: bindings.text('ahmxad/Naqsh'),
      GITHUB_BRANCH: bindings.text('main'),
      GITHUB_MEDIA_TOKEN: bindings.secret(),
      // Workers Builds deploy hook behind "Rebuild site" (ADR-004); its URL is a credential.
      DEPLOY_HOOK_URL: bindings.secret(),
    },
  },
}));
