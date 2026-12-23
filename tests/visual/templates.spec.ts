// Screenshot baselines of the public templates (Linux, generated in CI). Seed data comes from `npm run build:seed`.
import { expect, test } from '@playwright/test';
import { routes } from '../../src/config/routes';

const shots: [name: string, path: string, width: number, colorScheme: 'light' | 'dark'][] = [
  ['home', routes.home(), 1280, 'light'],
  ['home-mobile-dark', routes.home(), 390, 'dark'],
  ['article', routes.article('mongol-siege-of-baghdad-1258'), 1280, 'light'],
  ['article-dark', routes.article('house-of-wisdom-in-abbasid-baghdad'), 1280, 'dark'],
  ['article-presentation', routes.article('samarkand-on-the-silk-roads'), 1280, 'light'],
  ['article-rtl-mobile', routes.article('ابن-خلدون-والمقدمة'), 390, 'light'],
  ['categories', routes.categories(), 1280, 'light'],
  ['category-mobile', routes.category(['history', 'islamic-world']), 390, 'light'],
  ['connections', routes.connections(), 1280, 'light'],
  ['not-found', '/missing/', 1280, 'light'],
];

for (const [name, path, width, colorScheme] of shots) {
  test(name, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
  });
}
