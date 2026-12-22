// The like button on the production build. Turnstile's own script is replaced by a stub that returns the test
// token; the server still checks that token with Cloudflare's test secret.
import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { routes } from '../../src/config/routes';
import { copy } from '../../src/config/site.config';
import { DUMMY_TOKEN, stubTurnstile } from '../helpers/auth';

const ARTICLE = 'house-of-wisdom-in-abbasid-baghdad';
const count = async (page: Page) => ((await (await page.request.get(routes.likes(ARTICLE))).json()) as { count: number }).count;

test.beforeEach(async ({ page }) => {
  // A new reader each time: the server allows one like per address, browser and day.
  await page.setExtraHTTPHeaders({ 'CF-Connecting-IP': `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::1` });
});

test('likes once from the keyboard, says so, and remembers it', async ({ page }) => {
  const thirdParty: string[] = [];
  await stubTurnstile(page);
  page.on('request', (request) => {
    if (new URL(request.url()).hostname !== '127.0.0.1') thirdParty.push(request.url());
  });
  await page.goto(routes.article(ARTICLE));
  const button = page.getByRole('button', { name: copy.like });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(thirdParty, 'nothing third-party before the click').toEqual([]);

  const before = await count(page);
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.like').getByRole('status')).toHaveText(copy.likeThanks);
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).toBeFocused();
  // The pressed state has its own colors.
  expect((await new AxeBuilder({ page }).include('.like').analyze()).violations).toEqual([]);
  // Other browsers' tests may like the same article meanwhile, so only a lower bound is stable.
  expect(await count(page)).toBeGreaterThan(before);

  await page.reload();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
});

test('a blocked check is reported and nothing is counted as liked', async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/**', (route) => route.abort());
  await page.goto(routes.article(ARTICLE));
  const button = page.getByRole('button', { name: copy.like });
  await button.click();
  await expect(page.locator('.like').getByRole('status')).toHaveText(copy.likeFailed);
  await expect(button).toHaveAttribute('aria-pressed', 'false');
});

test('the endpoint does not reveal drafts and rejects malformed input', async ({ request, baseURL }) => {
  const headers = { Origin: baseURL! };
  for (const slug of ['canary-draft-do-not-publish', 'no-such-article']) {
    expect((await request.get(routes.likes(slug))).status()).toBe(404);
    expect((await request.post(routes.likes(slug), { headers, data: { token: DUMMY_TOKEN } })).status()).toBe(404);
  }
  expect((await request.post(routes.likes(ARTICLE), { headers, data: {} })).status()).toBe(400);
});

test('public pages run without breaking their own content security policy', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (/content.security.policy/i.test(message.text())) violations.push(message.text());
  });
  for (const path of [routes.home(), routes.article(ARTICLE), routes.article('samarkand-on-the-silk-roads'), routes.categories()]) await page.goto(path);
  expect(violations).toEqual([]);
});
