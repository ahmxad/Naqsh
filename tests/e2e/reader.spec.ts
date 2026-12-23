// Reader journeys against the production build (seed data from `npm run build:seed`).
import { expect, test } from '@playwright/test';
import { routes } from '../../src/config/routes';
import { copy } from '../../src/config/site.config';

const SIEGE = routes.article('mongol-siege-of-baghdad-1258');
const WISDOM = routes.article('house-of-wisdom-in-abbasid-baghdad');

test('home → article → footnote → back to the reference', async ({ page }) => {
  await page.goto(routes.home());
  await page.getByRole('link', { name: 'The House of Wisdom in Abbasid Baghdad' }).click();
  await expect(page).toHaveURL(WISDOM);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The House of Wisdom in Abbasid Baghdad');

  // The first note is cited twice: numbers come from first reference, both references link to the same note.
  const refs = page.locator('.prose .note-ref a');
  await expect(refs).toHaveText(['1', '2', '1']);
  await refs.nth(2).click();
  await expect(page).toHaveURL(/#note-fihrist$/);
  await expect(page.locator('#note-fihrist')).toBeInViewport();
  await page.getByRole('link', { name: copy.backToReference(2, 2) }).click();
  await expect(page).toHaveURL(/#ref-fihrist-2$/);
});

test('notes and sources: numbered notes and a primary/secondary bibliography', async ({ page }) => {
  await page.goto(WISDOM);
  await expect(page.getByRole('heading', { name: copy.notes })).toBeVisible();
  const notes = page.getByRole('region', { name: copy.notes }).getByRole('listitem');
  await expect(notes).toHaveCount(2);
  const sources = page.getByRole('region', { name: copy.sources });
  await expect(sources.getByRole('list', { name: copy.primarySources })).toContainText('Kitāb al-Fihrist');
  await expect(sources.getByRole('list', { name: copy.secondarySources })).toContainText('Greek Thought, Arabic Culture');
});

test('a citation has one period after an author who ends in an initial', async ({ page }) => {
  await page.goto(routes.article('samarkand-on-the-silk-roads'));
  await expect(page.getByRole('list', { name: copy.secondarySources })).toContainText('Bloom, Jonathan M. Paper Before Print');
});

test('documented facts and interpretation are labelled, not just coloured', async ({ page }) => {
  await page.goto(SIEGE);
  await expect(page.locator('[data-claim="fact"] .claim-label')).toHaveText(copy.claimLabels.fact);
  await expect(page.locator('[data-claim="interpretation"] .claim-label')).toHaveText(copy.claimLabels.interpretation);
});

test.describe('connection previews', () => {
  test('show on keyboard focus, hide on Escape, and come back on the next focus', async ({ page }) => {
    await page.goto(WISDOM);
    const link = page.getByRole('complementary', { name: copy.connections }).getByRole('link', { name: 'The Mongol Siege of Baghdad, 1258' });
    const preview = page.getByRole('tooltip').filter({ hasText: 'The fall of the Abbasid capital' });
    await expect(link).toHaveAccessibleDescription('The fall of the Abbasid capital to Hülegü’s army.');
    await expect(preview).toBeHidden();
    await link.focus();
    await expect(preview).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(preview).toBeHidden();
    await expect(link).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await link.focus();
    await expect(preview).toBeVisible();
  });

  test('show on hover and stay while the pointer moves onto them', async ({ page }) => {
    await page.goto(WISDOM);
    const link = page.getByRole('link', { name: 'The Mongol Siege of Baghdad, 1258' }).last();
    const preview = page.getByRole('tooltip').filter({ hasText: 'The fall of the Abbasid capital' });
    await link.hover();
    await expect(preview).toBeVisible();
    await preview.hover();
    await expect(preview).toBeVisible();
  });

  test('show the inverse label on the other article', async ({ page }) => {
    await page.goto(SIEGE);
    const panel = page.getByRole('complementary', { name: copy.connections });
    await expect(panel.getByRole('heading', { level: 3 })).toHaveText(['Predecessor']);
    await page.goto(WISDOM);
    await expect(page.getByRole('complementary', { name: copy.connections }).getByRole('heading', { level: 3 })).toContainText(['Consequence']);
  });
});

test('YouTube loads nothing until the reader clicks, then embeds youtube-nocookie', async ({ page }) => {
  const youtube: string[] = [];
  await page.route(/youtube|ytimg|googlevideo/, (route) => {
    youtube.push(route.request().url());
    return route.fulfill({ status: 204 });
  });
  await page.goto(SIEGE);
  await page.waitForLoadState('networkidle');
  expect(youtube).toEqual([]);
  await page.getByRole('link', { name: copy.videoLabel }).click();
  const frame = page.locator('.video iframe');
  await expect(frame).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}\?autoplay=1$/);
  await expect(frame).toBeFocused();
  await expect(page).toHaveURL(SIEGE);
});

test('category browsing: tree → category → breadcrumbs → narrower category', async ({ page }) => {
  await page.goto(routes.home());
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: copy.categories }).click();
  const history = page.locator('summary', { hasText: 'History' });
  await expect(page.getByRole('link', { name: 'Ancient Mediterranean' })).toBeVisible();
  await history.click();
  await expect(page.getByRole('link', { name: 'Ancient Mediterranean' })).toBeHidden();
  await history.click();
  await page.getByRole('link', { name: copy.allInCategory('Islamic World') }).click();
  await expect(page).toHaveURL(routes.category(['history', 'islamic-world']));
  const crumbs = page.getByRole('navigation', { name: copy.breadcrumbs });
  await expect(crumbs.getByRole('link')).toHaveText([copy.categories, 'History', 'Islamic World']);
  await expect(crumbs.getByRole('link', { name: 'Islamic World' })).toHaveAttribute('aria-current', 'page');
  // Subtree listing: posts filed under descendants appear here too.
  await expect(page.getByRole('heading', { name: 'The House of Wisdom in Abbasid Baghdad' })).toBeVisible();
  await page.getByRole('navigation', { name: copy.subcategories }).getByRole('link', { name: 'Abbasid Caliphate' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Abbasid Caliphate');
  await expect(page.getByRole('heading', { name: 'ابن خلدون والمقدمة' })).toBeHidden();
});

test('connection map: threads follow the pointer, a drag moves a star without opening it, a click opens it', async ({ page }) => {
  await page.goto(routes.connections());
  const map = page.locator('[data-graph]');
  const star = map.locator('[data-star]').filter({ hasText: 'The House of Wisdom' });
  await expect(map).toHaveClass(/drawn/);
  // The stars drift until paused; a drifting one never counts as stable, so hovering it needs the pause.
  const pause = page.getByRole('button', { name: copy.pauseMotion });
  await pause.click();
  await expect(pause).toHaveAttribute('aria-pressed', 'true');
  await star.locator('path').hover();
  await expect(map.locator('[data-edge].on')).toHaveCount(2);

  const before = (await star.locator('path').boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(before.x + 150, before.y + 60, { steps: 5 });
  await page.mouse.up();
  await expect(page).toHaveURL(routes.connections());
  expect((await star.locator('path').boundingBox())!.x).toBeGreaterThan(before.x + 60);

  await star.locator('path').click();
  await expect(page).toHaveURL(WISDOM);
});

test('connections are also listed as text', async ({ page }) => {
  await page.goto(routes.connections());
  const list = page.getByRole('region', { name: copy.connectionsList });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('link', { name: 'The Mongol Siege of Baghdad, 1258' })).toHaveAttribute('href', SIEGE);
});

test.describe('the gate on the home page', () => {
  test('scrolling walks through the doorway into the hall', async ({ page }) => {
    await page.goto(routes.home());
    await expect(page.locator('.plaque')).toBeVisible();
    await expect(page.locator('.welcome')).toBeHidden();
    await page.evaluate(() => scrollTo(0, innerHeight * 1.8));
    await expect(page.locator('.plaque')).toBeHidden();
    await expect(page.locator('.welcome')).toBeVisible();
  });

  test('stays a still page under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(routes.home());
    await page.evaluate(() => scrollTo(0, innerHeight * 0.5));
    await expect(page.locator('.plaque')).toBeVisible();
    await expect(page.locator('.welcome')).toBeVisible();
    expect(await page.locator('.wall .place').evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  });
});

test('Arabic articles render right-to-left', async ({ page }) => {
  await page.goto(routes.article('ابن-خلدون-والمقدمة'));
  const title = page.getByRole('heading', { level: 1 });
  await expect(title).toHaveText('ابن خلدون والمقدمة');
  expect(await title.evaluate((el) => getComputedStyle(el).direction)).toBe('rtl');
  expect(await page.locator('.prose').evaluate((el) => [el.getAttribute('lang'), getComputedStyle(el).direction])).toEqual(['ar', 'rtl']);
});

test('unknown URLs get the 404 page with a 404 status', async ({ page }) => {
  const response = await page.goto('/no/such/page/');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(copy.notFoundTitle);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('articles, notes, connections and the video link all still work', async ({ page }) => {
    await page.goto(SIEGE);
    await expect(page.locator('.prose')).toContainText('In February 1258');
    await page.locator('.prose .note-ref a').first().click();
    await expect(page).toHaveURL(/#note-rashid$/);
    await expect(page.getByRole('link', { name: copy.videoLabel })).toHaveAttribute('href', /^https:\/\/www\.youtube\.com\/watch\?v=/);
    await page.getByRole('link', { name: 'The House of Wisdom in Abbasid Baghdad' }).click();
    await expect(page).toHaveURL(WISDOM);
  });
});

test('keyboard walkthrough: every link and button on an article is reachable and visibly focused', async ({ page }) => {
  await page.goto(WISDOM);
  const total = await page.locator('a[href]:not([tabindex="-1"]), main button').count();
  const seen = new Set<string>();
  for (let i = 0; i < total + 5; i++) {
    await page.keyboard.press('Tab');
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      return { key: el.outerHTML.slice(0, 120) + (el.getAttribute('href') ?? ''), outline: getComputedStyle(el).outlineStyle };
    });
    if (!focused) continue;
    expect(focused.outline, focused.key).toBe('solid');
    seen.add(focused.key);
  }
  expect(seen.size).toBe(total);
});
