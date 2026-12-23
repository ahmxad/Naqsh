import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { routes } from '../../src/config/routes';
import { site } from '../../src/config/site.config';

// One URL per public template (seed data from `npm run build:seed`).
const pages = [
  routes.home(),
  routes.articles(),
  routes.article('mongol-siege-of-baghdad-1258'),
  routes.article('house-of-wisdom-in-abbasid-baghdad'),
  routes.article('ابن-خلدون-والمقدمة'),
  // Every presentation override: accent, forced dark scheme, centered layout, banner cover.
  routes.article('samarkand-on-the-silk-roads'),
  routes.categories(),
  routes.category(['history', 'islamic-world']),
  routes.connections(),
  routes.credits(),
  '/this-page-does-not-exist',
];
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const path of pages) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${path} has no WCAG 2.2 AA axe violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
      expect(violations.map((v) => `${v.id} (${v.nodes.length}): ${v.help}`)).toEqual([]);
    });
  }

  test(`${path} reflows at 320px without horizontal scrolling (WCAG 1.4.10)`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test('skip link is the first tab stop, visibly focused, and moves focus to main', async ({ page }) => {
  await page.goto(routes.home());
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: site.skipLinkLabel });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  const outline = await skip.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).toBe('solid');
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
});

test('prefers-reduced-motion removes transitions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(routes.home());
  const duration = await page.getByRole('link', { name: site.skipLinkLabel }).evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration.split(',').every((d) => parseFloat(d) === 0)).toBe(true);
});

test('Latin text uses Source Serif and Arabic text uses Noto Naskh (self-hosted)', async ({ page }) => {
  const fontRequests: string[] = [];
  page.on('request', (r) => { if (r.resourceType() === 'font') fontRequests.push(r.url()); });
  // An article with no Arabic anywhere on the page (the home page lists an Arabic title).
  await page.goto(routes.article('mongol-siege-of-baghdad-1258'));

  const loaded = () =>
    page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family);
    });
  expect((await loaded()).some((f) => f.includes('Source Serif'))).toBe(true);
  // Pages without Arabic never download the Arabic font.
  expect((await loaded()).some((f) => f.includes('Naskh'))).toBe(false);

  await page.evaluate(() => {
    document.querySelector('main')!.insertAdjacentHTML('beforeend', '<p lang="ar" dir="rtl">ابن خلدون — المقدمة</p>');
  });
  await expect.poll(async () => (await loaded()).some((f) => f.includes('Naskh'))).toBe(true);
  // Order matters on systems whose fallback fonts include Arabic (e.g. Times New Roman on Windows):
  // Naskh must come before every fallback, or it is never reached there.
  const stack = await page.locator('p[lang="ar"]').evaluate((el) => getComputedStyle(el).fontFamily.split(','));
  expect(stack[0]).toContain('Naskh');
  for (const url of fontRequests) expect(new URL(url).origin).toBe(new URL(page.url()).origin);
});
