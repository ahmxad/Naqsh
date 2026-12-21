import { bindings, defineConfig } from 'cf/config';

// Worker name and bindings. Secrets go in .dev.vars locally / Cloudflare secrets in production, never here.
export default defineConfig(() => ({
  worker: {
    name: 'naqsh',
    compatibilityDate: '2026-12-16',
    env: {
      DB: bindings.d1({ name: 'naqsh', id: '5f0c7a3e-2b1d-4c8e-9a6f-1d2e3f4a5b6c' }),
    },
  },
}));
