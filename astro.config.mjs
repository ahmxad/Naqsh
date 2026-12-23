// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import { routes } from './src/config/routes';
import { site } from './src/config/site.config';

import serifRanges from '@fontsource-variable/source-serif-4/unicode.json' with { type: 'json' };

// Fonts are self-hosted from pinned npm packages (OFL); no CDN at build or run time.
const localFonts = fontProviders.npm({ remote: false });

// The npm provider only reads the package's upright index.css, so Source Serif's
// upright + italic faces are declared from the package's own files and unicode ranges.
const serifSubsets = /** @type {const} */ (['latin', 'latin-ext']);
const serifVariants = serifSubsets.flatMap((subset) =>
  /** @type {const} */ (['normal', 'italic']).map((style) => ({
    src: /** @type {[string]} */ ([`@fontsource-variable/source-serif-4/files/source-serif-4-${subset}-wght-${style}.woff2`]),
    weight: '200 900',
    style,
    unicodeRange: /** @type {[string, ...string[]]} */ (serifRanges[subset].split(',')),
  })),
);

// Framework wiring only. Site values live in src/config/, visual values in src/styles/tokens.css (CLAUDE.md §5).
export default defineConfig({
  site: site.url,
  adapter: cloudflare({
    // Optimize images at build time (sharp) instead of the Cloudflare Images binding (ADR-005).
    imageService: 'compile',
    // Prerendered pages read D1 at build time. NAQSH_D1_STATE lets verify/CI build from a seeded throwaway
    // database without touching the dev one (scripts/d1-local.ts uses the same variable).
    persistState: process.env.NAQSH_D1_STATE ? { path: process.env.NAQSH_D1_STATE } : true,
  }),
  // Admin sessions live in D1 (ADR-002); turn off the adapter's default KV session store.
  session: false,
  // Strict CSP with a hash for every inline script and style; the headers <meta> can't carry are in public/_headers
  // and src/server/security-headers.ts. Turnstile: like button and admin sign-in. YouTube: click-to-load videos.
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "base-uri 'none'",
        "form-action 'self'",
        "object-src 'none'",
        "frame-src https://challenges.cloudflare.com https://www.youtube-nocookie.com",
      ],
      scriptDirective: { resources: ["'self'", 'https://challenges.cloudflare.com'] },
      // style="" attributes only (admin category indentation), never <style> or <link>.
      styleDirective: { resources: [{ resource: "'unsafe-inline'", kind: 'attribute' }] },
    },
  },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Source Serif 4 Variable',
      cssVariable: '--font-source-serif',
      options: { variants: /** @type {[typeof serifVariants[0], ...typeof serifVariants]} */ (serifVariants) },
      fallbacks: ['Georgia', 'serif'],
    },
    {
      // Display face for headings.
      provider: localFonts,
      name: 'Marcellus',
      cssVariable: '--font-marcellus',
      options: { package: '@fontsource/marcellus' },
      weights: [400],
      styles: ['normal'],
      subsets: ['latin', 'latin-ext'],
      // No fallbacks: tokens.css continues with Source Serif, which has its own metric-matched ones.
      fallbacks: [],
    },
    {
      provider: localFonts,
      name: 'Noto Naskh Arabic Variable',
      cssVariable: '--font-naskh',
      options: { package: '@fontsource-variable/noto-naskh-arabic' },
      weights: ['400 700'],
      styles: ['normal'],
      // Arabic subset only: its unicode-range makes Latin text skip it, and pages without Arabic never download it.
      subsets: ['arabic'],
      // No fallbacks: tokens.css lists Naskh *before* Source Serif, so a generic fallback here would swallow Latin text.
      fallbacks: [],
    },
  ],
  integrations: [
    {
      name: 'naqsh-dev-pages',
      hooks: {
        'astro:config:setup': ({ command, injectRoute }) => {
          if (command === 'dev') injectRoute({ pattern: routes.styleGuide(), entrypoint: './src/dev/styleguide.astro' });
        },
      },
    },
  ],
});
