/** Site identity and copy — the single source of truth (CLAUDE.md §5). */
export const site = {
  name: 'Naqsh',
  /** Production origin for canonical, feed and sitemap URLs. Placeholder until the domain is chosen (Phase 9). */
  url: 'https://naqsh.example',
  tagline: 'History, Geography, Timelines',
  description:
    'A public archive of historical research: sourced articles, cited evidence, and the connections between events, people and civilizations.',
  lang: 'en',
  dir: 'ltr',
  skipLinkLabel: 'Skip to content',
  /**
   * Public Turnstile key for the like button and admin sign-in. This is Cloudflare's always-passes test key:
   * it only works with the matching test secret, so a production secret rejects it until Phase 9 sets the real one.
   */
  turnstileSiteKey: '1x00000000000000000000AA',
  footerNote: 'Research shared freely, with sources cited on every article.',
} as const;

/** Reader-facing interface text (English; article content carries its own language). */
export const copy = {
  latestArticles: 'Latest articles',
  allArticles: 'All articles',
  noArticles: 'No articles yet.',
  published: 'Published',
  updated: 'Updated',
  categories: 'Categories',
  categoriesIntro: 'Browse the archive by subject. Each category includes the articles in its subcategories.',
  subcategories: 'Narrow down',
  allInCategory: (name: string) => `All articles in ${name}`,
  breadcrumbs: 'Breadcrumb',
  filedUnder: 'Filed under',
  notes: 'Notes',
  backToReference: (n: number, of: number) => (of > 1 ? `Back to reference ${n} of ${of}` : 'Back to reference'),
  sources: 'Sources',
  primarySources: 'Primary sources',
  secondarySources: 'Secondary sources',
  archived: 'archived copy',
  accessed: 'accessed',
  connections: 'Connections',
  claimLabels: { fact: 'Documented', interpretation: 'Interpretation' },
  like: 'Like this article',
  likeCount: (n: number) => (n === 1 ? '1 like' : `${n} likes`),
  likeChecking: 'Checking…',
  likeThanks: 'Thank you. Your like was counted.',
  likeFailed: 'Your like could not be saved. Please try again later.',
  videoLabel: 'Play video (loads YouTube)',
  rssTitle: 'RSS feed',
  notFoundTitle: 'Page not found',
  notFoundText: 'There is nothing at this address. It may have moved, or it may never have existed.',
} as const;
