/** Every URL in the app is built here (CLAUDE.md §5). Add a route together with its page. */
const segment = (slug: string) => encodeURIComponent(slug);

export const routes = {
  home: () => '/',
  articles: () => '/articles/',
  article: (slug: string) => `/articles/${segment(slug)}/`,
  categories: () => '/categories/',
  /** A category by its slug path from the root, e.g. ['history', 'islamic-world']. */
  category: (slugPath: readonly string[]) => `/categories/${slugPath.map(segment).join('/')}/`,
  connections: () => '/connections/',
  credits: () => '/credits/',
  /** Like count (GET) and like (POST) of a published article. */
  likes: (slug: string) => `/api/likes/${segment(slug)}/`,
  rss: () => '/rss.xml',
  sitemap: () => '/sitemap.xml',
  robots: () => '/robots.txt',
  favicon: () => '/favicon.svg',
  /** Dev-only token reference page (injected in astro.config.mjs, never built for production). */
  styleGuide: () => '/styleguide',
} as const;

/** Admin dashboard (on-demand, guarded in src/middleware.ts). Posts are addressed by id: slugs change. */
export const adminRoutes = {
  login: () => '/admin/login/',
  logout: () => '/admin/logout/',
  overview: () => '/admin/',
  posts: () => '/admin/posts/',
  connections: () => '/admin/connections/',
  newPost: () => '/admin/posts/new/',
  post: (id: number) => `/admin/posts/${id}/`,
  postNotes: (id: number) => `/admin/posts/${id}/notes/`,
  postConnections: (id: number) => `/admin/posts/${id}/connections/`,
  postPreview: (id: number) => `/admin/posts/${id}/preview/`,
  sources: () => '/admin/sources/',
  categories: () => '/admin/categories/',
  media: () => '/admin/media/',
  rebuild: () => '/admin/rebuild/',
} as const;

/** Paths behind the admin session. These and /api/ are also listed as runWorkerFirst in cloudflare.config.ts. */
export const isAdminPath = (path: string) => path === '/admin' || path.startsWith('/admin/');

/** Absolute URL for feeds, sitemaps, canonical and Open Graph tags. */
export const absoluteUrl = (path: string, site: string) => new URL(path, site).href;
