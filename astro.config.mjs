// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

// Framework wiring only. Site values live in src/config/ (CLAUDE.md §5).
export default defineConfig({
  adapter: cloudflare({
    // Optimize images at build time (sharp) instead of the Cloudflare Images binding (ADR-005).
    imageService: 'compile',
  }),
  // Admin sessions live in D1 (ADR-002); turn off the adapter's default KV session store.
  session: false,
});
