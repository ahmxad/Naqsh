/** Every URL in the app is built here (CLAUDE.md §5). Add a route together with its page. */
export const routes = {
  home: () => '/',
  /** Dev-only token reference page (injected in astro.config.mjs, never built for production). */
  styleGuide: () => '/styleguide',
} as const;
