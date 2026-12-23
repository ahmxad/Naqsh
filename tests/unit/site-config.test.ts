import { describe, expect, it } from 'vitest';
import { site } from '../../src/config/site.config';
import { adminRoutes, isAdminPath, routes } from '../../src/config/routes';
import { primaryNav } from '../../src/config/navigation';

describe('site config', () => {
  it('declares a canonical BCP 47 language and a text direction', () => {
    expect(Intl.getCanonicalLocales(site.lang)).toEqual([site.lang]);
    expect(['ltr', 'rtl']).toContain(site.dir);
  });

  it('has a search-friendly description (50–160 characters)', () => {
    expect(site.description.length).toBeGreaterThanOrEqual(50);
    expect(site.description.length).toBeLessThanOrEqual(160);
  });
});

describe('routes', () => {
  const samples: { [K in keyof typeof routes]: Parameters<(typeof routes)[K]> } = {
    home: [], articles: [], article: ['ابن-خلدون'], categories: [], category: [['history', 'islamic-world']],
    connections: [], credits: [],
    likes: ['x'],
    rss: [], sitemap: [], robots: [], favicon: [], styleGuide: [],
  };
  const build = (name: keyof typeof routes) => (routes[name] as (...a: unknown[]) => string)(...samples[name]);

  it.each(Object.keys(routes) as (keyof typeof routes)[])('%s builds a root-relative, URL-safe path', (name) => {
    expect(build(name)).toMatch(/^\/(?!\/)[\x21-\x7e]*$/);
  });

  it('percent-encodes Unicode slugs', () => {
    expect(routes.article('ابن-خلدون')).toBe(`/articles/${encodeURIComponent('ابن-خلدون')}/`);
    expect(routes.category(['history', 'islamic-world'])).toBe('/categories/history/islamic-world/');
  });

  it('has an absolute https site URL without a path', () => {
    expect(new URL(site.url).origin).toBe(site.url);
    expect(site.url).toMatch(/^https:/);
  });

  it('admin routes all live under the guarded admin path', () => {
    for (const build of Object.values(adminRoutes)) expect(isAdminPath(build(1))).toBe(true);
  });

  it('navigation links only to declared routes', () => {
    const known = new Set((Object.keys(routes) as (keyof typeof routes)[]).map(build));
    for (const item of primaryNav) expect(known).toContain(item.href);
  });
});
