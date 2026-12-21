import { describe, expect, it } from 'vitest';
import { site } from '../../src/config/site.config';
import { routes } from '../../src/config/routes';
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
  it.each(Object.entries(routes))('%s builds a root-relative path', (_name, build) => {
    expect(build()).toMatch(/^\/[^/]?/);
  });

  it('navigation links only to declared routes', () => {
    const known = new Set(Object.values(routes).map((r) => r()));
    for (const item of primaryNav) expect(known).toContain(item.href);
  });
});
