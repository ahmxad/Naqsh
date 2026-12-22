// Who may reach what on the production build (PLAN.md → Phase 7 acceptance).
import { randomBytes } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { adminRoutes, routes } from '../../src/config/routes';
import { DUMMY_TOKEN, TEST_PASSWORD } from '../helpers/auth';

const pages = [
  '/admin',
  adminRoutes.posts(),
  adminRoutes.newPost(),
  adminRoutes.post(1),
  adminRoutes.postNotes(1),
  adminRoutes.postConnections(1),
  adminRoutes.postPreview(4),
  adminRoutes.sources(),
  adminRoutes.categories(),
  adminRoutes.media(),
  // These only handle POST, so nothing but the middleware can redirect a GET: proves its guard works on its own.
  adminRoutes.rebuild(),
  adminRoutes.logout(),
];
const endpoints = pages.slice(1);
const forged = `__Host-naqsh_session=${'a'.repeat(64)}`;

/** A fresh address per call, so attempts left in the database by an earlier run don't lock this one out. */
const freshIp = () => `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::1`;
const signIn = (request: APIRequestContext, origin: string, password: string, ip = freshIp()) =>
  request.post(adminRoutes.login(), {
    headers: { Origin: origin, 'CF-Connecting-IP': ip },
    form: { intent: 'login', password, 'cf-turnstile-response': DUMMY_TOKEN },
    maxRedirects: 0,
  });

for (const [who, cookie] of [['anonymous', ''], ['forged session', forged]] as const) {
  test(`${who}: pages redirect to sign-in and changes are refused`, async ({ request, baseURL }) => {
    for (const path of pages) {
      const response = await request.get(path, { headers: { Cookie: cookie }, maxRedirects: 0 });
      expect(response.status(), path).toBe(303);
      expect(response.headers().location, path).toBe(adminRoutes.login());
    }
    for (const path of endpoints) {
      const response = await request.post(path, { headers: { Cookie: cookie, Origin: baseURL! }, form: { intent: 'create', title: 'x' }, maxRedirects: 0 });
      expect(response.status(), path).toBe(401);
    }
  });
}

test('spelling an admin path differently does not get past the guard', async ({ request, baseURL }) => {
  for (const path of ['/%61dmin/', '//admin/', '/admin//', '/Admin/', '/x/../admin/posts/4/preview/', '/%61dmin/posts/4/preview/']) {
    const response = await request.get(`${baseURL}${path}`, { maxRedirects: 0 });
    expect(response.status(), path).not.toBe(200);
    expect(await response.text(), path).not.toMatch(/CANARY/);
  }
});

test('the image endpoint serves only built images', async ({ request }) => {
  for (const href of ['/admin/posts/4/preview/', 'https://example.com/x.png', '//example.com/x.png']) {
    const response = await request.get(`/_image?href=${encodeURIComponent(href)}&w=100&h=100&f=webp`, { maxRedirects: 0 });
    expect(response.status(), href).toBeGreaterThanOrEqual(400);
  }
});

test('changes from another origin, or without one, are refused', async ({ request }) => {
  for (const headers of [{ Origin: 'https://evil.example' }, {}] as Record<string, string>[]) {
    expect((await request.post(adminRoutes.login(), { headers, form: { intent: 'login', password: TEST_PASSWORD } })).status()).toBe(403);
    expect((await request.post(routes.likes('house-of-wisdom-in-abbasid-baghdad'), { headers, data: { token: DUMMY_TOKEN } })).status()).toBe(403);
  }
});

test('signing in sets a hardened cookie that works until sign-out', async ({ request, baseURL }) => {
  const response = await signIn(request, baseURL!, TEST_PASSWORD);
  expect(response.status()).toBe(303);
  const setCookie = response.headers()['set-cookie'];
  expect(setCookie).toMatch(/^__Host-naqsh_session=[0-9a-f]{64};/);
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) expect(setCookie).toContain(attribute);

  const Cookie = setCookie.split(';')[0];
  const preview = await request.get(adminRoutes.postPreview(4), { headers: { Cookie } });
  expect(preview.status()).toBe(200);
  expect(await preview.text()).toContain('CANARY-DRAFT');
  // Images on admin pages are served by the Worker, not prebuilt like the public ones.
  const src = /<img[^>]*\ssrc="([^"]+)"/.exec(await (await request.get(adminRoutes.media(), { headers: { Cookie } })).text())![1].replaceAll('&amp;', '&').replaceAll('&#38;', '&');
  const image = await request.get(src);
  expect(image.status(), src).toBe(200);
  expect(image.headers()['content-type']).toMatch(/^image\//);
  // What a browser sends when it shows the image again.
  const again = await request.get(src, { headers: { 'If-None-Match': image.headers().etag ?? '*', 'Cache-Control': 'max-age=0' } });
  expect([200, 304]).toContain(again.status());
  expect(again.headers()['x-content-type-options']).toBe('nosniff');
  expect((await request.post(adminRoutes.logout(), { headers: { Cookie, Origin: baseURL! }, form: {}, maxRedirects: 0 })).status()).toBe(303);
  expect((await request.get(adminRoutes.posts(), { headers: { Cookie }, maxRedirects: 0 })).status()).toBe(303);
});

test('repeated wrong passwords lock the address out, even for the right password', async ({ request, baseURL }) => {
  const ip = freshIp();
  for (let i = 0; i < 5; i++) expect(await (await signIn(request, baseURL!, 'wrong', ip)).text()).toContain('That password is not right.');
  const locked = await signIn(request, baseURL!, TEST_PASSWORD, ip);
  expect(await locked.text()).toContain('Too many attempts');
  expect(locked.headers()['set-cookie']).toBeUndefined();
});

test('the sign-in page does not repeat a notice from its URL', async ({ request }) => {
  const response = await request.get(`${adminRoutes.login()}?notice=Call+this+number`);
  expect(response.status()).toBe(200);
  expect(await response.text()).not.toContain('Call this number');
});

test('static pages, admin pages and the API all send the security headers', async ({ request }) => {
  for (const path of [routes.home(), adminRoutes.login(), routes.likes('house-of-wisdom-in-abbasid-baghdad')]) {
    const headers = (await request.get(path)).headers();
    expect(headers['content-security-policy'], path).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy'], path).toContain('camera=()');
  }
  expect((await request.get(adminRoutes.login())).headers()['content-security-policy']).toMatch(/script-src 'self' https:\/\/challenges\.cloudflare\.com/);
});
