/** Every URL in the app is built here (CLAUDE.md §5). Add a route together with its page. */
const segment = (slug: string) => encodeURIComponent(slug);

export const routes = {
  home: () => '/',
  articles: () => '/articles/',
  article: (slug: string) => `/articles/${segment(slug)}/`,
  categories: () => '/categories/',
  /** A category by its slug path from the root, e.g. ['history', 'islamic-world']. */
  category: (slugPath: readonly string[]) => `/categories/${slugPath.map(segment).join('/')}/`,
  rss: () => '/rss.xml',
  sitemap: () => '/sitemap.xml',
  robots: () => '/robots.txt',
  /** Dev-only token reference page (injected in astro.config.mjs, never built for production). */
  styleGuide: () => '/styleguide',
} as const;

/** Absolute URL for feeds, sitemaps, canonical and Open Graph tags. */
export const absoluteUrl = (path: string, site: string) => new URL(path, site).href;
