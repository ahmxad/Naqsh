import { bindings, defineConfig } from 'cf/config';

// Worker name and bindings. Secrets go in .dev.vars locally / Cloudflare secrets in production, never here.
export default defineConfig(() => ({
  worker: {
    name: 'naqsh',
    compatibilityDate: '2026-12-16',
    env: {
      DB: bindings.d1({ name: 'naqsh' }),
    },
  },
}));
