// Every built page: SEO metadata, internal links, feeds, drafts and per-article JS (run `npm run build:seed` first).
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { site } from '../../src/config/site.config';
import { routes } from '../../src/config/routes';

const assets = '.cloudflare/output/v1/workers/default/assets';
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const files = existsSync(assets) ? walk(assets) : [];

/** Site path of a built HTML file: articles/x/index.html → /articles/x/ */
const pathOf = (file: string) => `/${relative(assets, file).replace(/index\.html$/, '').replace(/\.html$/, '')}`;
const pages = files.filter((f) => f.endsWith('.html')).map((file) => ({ file, path: pathOf(file), html: readFileSync(file, 'utf8') }));
const notFound = pages.find((p) => p.path === '/404')!;
const indexable = pages.filter((p) => p !== notFound);

/** The built file a root-relative URL resolves to, or undefined. */
function fileFor(url: string): string | undefined {
  const path = decodeURIComponent(new URL(url, 'http://x').pathname);
  return [join(assets, path), join(assets, path, 'index.html')].find((f) => existsSync(f) && statSync(f).isFile());
}
const attr = (html: string, re: RegExp) => re.exec(html)?.[1];
const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

describe('built pages', () => {
  it('include every public template', () => {
    const paths = pages.map((p) => p.path);
    for (const path of [routes.home(), routes.articles(), routes.categories(), '/404']) expect(paths).toContain(path);
    expect(paths.some((p) => p.startsWith('/articles/') && p !== routes.articles())).toBe(true);
    expect(paths.some((p) => p.startsWith('/categories/') && p !== routes.categories())).toBe(true);
  });

  it.each(indexable.map((p) => [p.path, p] as const))('%s has complete SEO metadata', (path, { html }) => {
    expect(html.match(/<h1[\s>]/g), 'exactly one h1').toHaveLength(1);
    expect(html).toMatch(/<title>[^<]+<\/title>/);
    const description = attr(html, /<meta name="description" content="([^"]*)"/);
    expect(description?.length).toBeGreaterThan(10);
    const canonical = attr(html, /<link rel="canonical" href="([^"]*)"/);
    expect(canonical && decodeURI(new URL(canonical).pathname)).toBe(decodeURI(path));
    expect(new URL(canonical!).origin).toBe(site.url);
    for (const property of ['og:type', 'og:title', 'og:description', 'og:url', 'og:site_name']) {
      expect(html, property).toMatch(new RegExp(`<meta property="${property}" content="[^"]+"`));
    }
    expect(html).toContain(`<link rel="alternate" type="application/rss+xml"`);
  });

  it('keeps the 404 page out of search results', () => {
    expect(notFound.html).toContain('<meta name="robots" content="noindex"');
    expect(notFound.html).not.toContain('rel="canonical"');
  });

  it.each(pages.map((p) => [p.path, p] as const))('%s has no broken internal links or fragments', (_path, { html }) => {
    const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const [, raw] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      const url = decode(raw);
      if (/^(?:[a-z]+:)?\/\//i.test(url) || /^mailto:/.test(url)) continue;
      if (url.startsWith('#')) {
        expect(ids, `fragment ${url}`).toContain(url.slice(1));
        continue;
      }
      const target = fileFor(url);
      expect(target, `link ${url}`).toBeDefined();
      const hash = new URL(url, 'http://x').hash.slice(1);
      if (hash) expect(readFileSync(target!, 'utf8'), `fragment ${url}`).toContain(`id="${decodeURIComponent(hash)}"`);
    }
  });

  it('links to every indexable page from some other page (no orphans)', () => {
    const linked = new Set(
      pages.flatMap((p) => [...p.html.matchAll(/<a\s[^>]*href="(\/[^"#]*)/g)].filter(([, href]) => fileFor(href) !== p.file).map(([, href]) => fileFor(decode(href)))),
    );
    expect(indexable.filter((p) => !linked.has(p.file)).map((p) => p.path)).toEqual([]);
  });

  it('never contains the canary draft', () => {
    for (const f of files.filter((f) => /\.(html|xml|txt|json|js)$/.test(f))) expect(readFileSync(f, 'utf8'), f).not.toMatch(/CANARY/i);
  });

  it('renders Arabic articles right-to-left with the right language', () => {
    const arabic = pages.find((p) => /<h1[^>]*>[^<]*[\u0600-\u06FF]/.test(p.html) || /<header lang="ar"/.test(p.html));
    expect(arabic, 'the seed has an Arabic article').toBeDefined();
    expect(arabic!.html).toMatch(/<header lang="ar" dir="rtl"/);
    expect(arabic!.html).toMatch(/<div class="prose" lang="ar" dir="rtl"/);
    expect(arabic!.html).toMatch(/<html lang="en" dir="ltr"/);
  });
});

describe('per-post presentation (seed post 5 sets every override)', () => {
  const page = pages.find((p) => p.path === routes.article('samarkand-on-the-silk-roads'))!;

  it('applies the accent, forced scheme and layout', () => {
    expect(page.html).toMatch(/<html lang="en" dir="ltr" data-accent="madder" data-theme="dark"/);
    expect(page.html).toContain('<meta name="color-scheme" content="dark">');
    expect(page.html).toMatch(/data-layout="centered"/);
  });

  it('leaves the defaults off other articles', () => {
    const plain = pages.find((p) => p.path === routes.article('house-of-wisdom-in-abbasid-baghdad'))!;
    expect(plain.html).not.toMatch(/<html[^>]*data-(accent|theme)=/);
    expect(plain.html).toContain('<meta name="color-scheme" content="light dark">');
  });

  it('renders the cover as a responsive image with alt text and dimensions', () => {
    const img = /<img [^>]*>/.exec(/<figure class="cover"[\s\S]*?<\/figure>/.exec(page.html)![0])![0];
    expect(img).toMatch(/alt="[^"]{10,}"/);
    expect(img).toMatch(/width="\d+" height="\d+"/);
    const candidates = [...page.html.matchAll(/srcset="([^"]+)"/g)].flatMap((m) => m[1].split(',').map((c) => c.trim().split(' ')[0]));
    expect(candidates.length).toBeGreaterThanOrEqual(6);
    for (const src of candidates) expect(fileFor(src), src).toBeDefined();
  });
});

describe('feeds', () => {
  const sitemap = readFileSync(join(assets, 'sitemap.xml'), 'utf8');
  const rss = readFileSync(join(assets, 'rss.xml'), 'utf8');
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1]));

  it('sitemap lists exactly the indexable pages, as absolute URLs', () => {
    expect(locs.every((u) => u.startsWith(site.url))).toBe(true);
    expect(locs.map((u) => fileFor(new URL(u).pathname)).sort()).toEqual(indexable.map((p) => p.file).sort());
  });

  it('robots.txt points at the sitemap', () => {
    expect(readFileSync(join(assets, 'robots.txt'), 'utf8')).toContain(`Sitemap: ${new URL(routes.sitemap(), site.url).href}`);
  });

  it('RSS items link to built articles', () => {
    const links = [...rss.matchAll(/<item>[\s\S]*?<link>([^<]+)<\/link>/g)].map((m) => decode(m[1]));
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(fileFor(new URL(link).pathname), link).toMatch(/articles/);
  });
});

describe('JavaScript per article (≤ 15 KB gzipped, CLAUDE.md §7)', () => {
  const articles = pages.filter((p) => p.path.startsWith('/articles/') && p.path !== routes.articles());
  it.each(articles.map((p) => [p.path, p] as const))('%s', (_path, { html }) => {
    const inline = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]).join('');
    const external = [...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)].map((m) => readFileSync(fileFor(m[1])!, 'utf8')).join('');
    expect(gzipSync(inline + external).length).toBeLessThanOrEqual(15 * 1024);
  });
});
