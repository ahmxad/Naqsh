// The live site after a deploy. Read-only and without secrets: it never signs in, likes or writes.
import { describe, expect, it } from 'vitest';
import { adminRoutes, routes } from '../../src/config/routes';
import { site } from '../../src/config/site.config';
import { securityHeaders } from '../../src/server/security-headers';

const get = (path: string, init?: RequestInit) => fetch(new URL(path, site.url), { redirect: 'manual', ...init });

describe(site.url, () => {
  it.each([routes.home(), routes.articles(), routes.categories(), routes.rss(), routes.robots()])('serves %s with the security headers', async (path) => {
    const response = await get(path);
    expect(response.status).toBe(200);
    for (const [name, value] of Object.entries(securityHeaders)) expect(response.headers.get(name)).toContain(value);
  });

  it('serves every page in the sitemap', async () => {
    const sitemap = await (await get(routes.sitemap())).text();
    const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect((await fetch(url)).status, url).toBe(200);
  }, 120_000);

  it('answers unknown paths with the 404 page', async () => {
    const response = await get('/no-such-page/');
    expect(response.status).toBe(404);
    expect(await response.text()).toContain(site.name);
  });

  it('keeps the dashboard behind sign-in, with the real Turnstile widget', async () => {
    const dashboard = await get(adminRoutes.posts());
    expect(dashboard.status).toBe(303);
    expect(dashboard.headers.get('location')).toContain(adminRoutes.login());
    const login = await get(adminRoutes.login());
    expect(login.status).toBe(200);
    expect(await login.text()).toMatch(/data-sitekey="0x/);
  });

  it('refuses a sign-in from another origin', async () => {
    const body = new URLSearchParams({ intent: 'login', password: 'x' });
    expect((await get(adminRoutes.login(), { method: 'POST', body, headers: { Origin: 'https://example.com' } })).status).toBe(403);
  });
});
