import { bindings, defineConfig } from 'cf/config';

// Set by `npm run deploy` and `npm run deploy:preview`: read the remote database while prerendering and use the real
// Turnstile widget. Every other build (dev, tests, CI) stays on local data and Turnstile's always-passes test key.
const deploying = process.env.NAQSH_DEPLOY === '1';

// Worker name and bindings. Secrets go in .dev.vars locally / Cloudflare secrets in production, never here.
export default defineConfig(({ isPreview }) => ({
  worker: {
    name: 'naqsh',
    compatibilityDate: '2026-12-16',
    // Public pages are static assets; unknown paths get the prerendered 404.html with a 404 status.
    // That answers unmatched paths in the assets layer, so on-demand routes must reach the Worker first
    // (keep in step with src/config/routes.ts). /_image serves the images on admin pages, which aren't prerendered.
    assets: { notFoundHandling: '404-page', runWorkerFirst: ['/admin', '/admin/*', '/api/*', '/_image'] },
    env: {
      // Previews get their own database and no secrets, so sign-in and likes fail closed there.
      DB: isPreview
        ? bindings.d1({ name: 'naqsh-preview', id: '1702c099-f146-4c85-a768-fdfc7f3452a5', dev: { remote: deploying } })
        : bindings.d1({ name: 'naqsh', id: '298b356f-4c60-4dff-b4dd-f8b14f1c1d3d', dev: { remote: deploying } }),
      // Media uploads commit images to this repo (ADR-003, src/server/github-media.ts).
      GITHUB_REPO: bindings.text('ahmxad/Naqsh'),
      GITHUB_BRANCH: bindings.text('main'),
      GITHUB_MEDIA_TOKEN: !isPreview && bindings.secret(),
      // Workers Builds deploy hook behind "Rebuild site" (ADR-004); its URL is a credential.
      DEPLOY_HOOK_URL: !isPreview && bindings.secret(),
      // Admin sign-in and likes; `npm run admin:password` prints the first two (ADR-002).
      ADMIN_PASSWORD_HASH: !isPreview && bindings.secret(),
      HASH_SECRET: !isPreview && bindings.secret(),
      TURNSTILE_SECRET_KEY: !isPreview && bindings.secret(),
      // Public half of the Turnstile widget. The test key only works with the matching test secret, and the real one only on the site's own host.
      TURNSTILE_SITE_KEY: bindings.text(deploying && !isPreview ? '0x4AAAAAAG8phryMdNdu22QC' : '1x00000000000000000000AA'),
    },
  },
}));
