// The editorial journey through the dashboard (astro dev, fresh seed; see playwright.config.ts).
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { adminRoutes, routes } from '../../src/config/routes';

const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const notice = (page: Page) => page.getByRole('status');

test('create → cite → categorize → connect → publish → visible on the public site', async ({ page }) => {
  // Many first visits, each compiled on demand by astro dev: over 30 s on a busy machine.
  test.setTimeout(90_000);
  const title = 'The Battle of Talas, 751';
  const article = routes.article('the-battle-of-talas-751');

  // Create a draft.
  await page.goto(adminRoutes.posts());
  await page.getByRole('link', { name: 'New post' }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByRole('button', { name: 'Create draft' }).click();
  await expect(notice(page)).toHaveText('Draft created.');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);

  // Write the body with a note reference, file it under a category.
  await page.getByLabel('Excerpt').fill('Abbasid and Tang armies meet in Central Asia.');
  await page.getByLabel(/^Body/).fill('In 751 an Abbasid army defeated a Tang force near the Talas river.[^bloom]');
  await page.getByRole('checkbox', { name: 'Silk Roads' }).check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(notice(page)).toHaveText('Post saved.');
  await expect(page.getByText('The text references notes that don')).toContainText('[^bloom]');

  // Cite a source from the library for the missing note (its key is suggested).
  await page.getByRole('navigation', { name: 'Post' }).getByRole('link', { name: 'Notes' }).click();
  const add = page.locator('form').filter({ has: page.getByRole('button', { name: 'Add note' }) });
  await expect(add.getByLabel(/^Key/)).toHaveValue('bloom');
  await add.getByLabel(/^Cites/).selectOption({ label: 'Bloom, Jonathan M. — Paper Before Print: The History and Impact of Paper in the Islamic World (secondary)' });
  await add.getByLabel(/^Locator/).fill('pp. 42–45');
  await add.getByRole('button', { name: 'Add note' }).click();
  await expect(notice(page)).toHaveText('Note added.');
  await expect(page.getByText('The text references notes that don')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Note 1: bloom' })).toBeVisible();

  // Connect it to another article.
  await page.getByRole('navigation', { name: 'Post' }).getByRole('link', { name: 'Connections' }).click();
  await page.getByLabel('Find a post by title').fill('Samarkand');
  await page.getByRole('button', { name: 'Search' }).click();
  await page.getByLabel('Kind').selectOption({ label: 'Related event' });
  await page.getByRole('button', { name: 'Connect Samarkand on the Silk Roads' }).click();
  await expect(notice(page)).toHaveText('Connected.');
  await expect(page.getByRole('link', { name: 'Samarkand on the Silk Roads' })).toBeVisible();

  // The overview counts it and says what the draft still is; the map ties the two posts together.
  await page.goto(adminRoutes.overview());
  await expect(page.getByRole('region', { name: 'Continue writing' }).getByRole('link', { name: title })).toBeVisible();
  await page.goto(adminRoutes.connections());
  await expect(page.getByRole('row', { name: new RegExp(title) }).first()).toContainText('Samarkand on the Silk Roads');

  // Still a draft: not listed publicly. (Not requested directly: astro dev caches getStaticPaths, so a 404 here would stick.)
  await page.goto(routes.articles());
  await expect(page.getByRole('link', { name: title })).toHaveCount(0);
  await page.goto(adminRoutes.posts());
  await page.getByRole('link', { name: title }).click();

  // Publish.
  await page.getByRole('button', { name: 'Save and publish' }).click();
  await expect(notice(page)).toHaveText('Post saved and published.');
  await expect(page.getByText('Changes not yet on the public site')).toBeVisible();

  // The public page shows the article, its cited source, category and connection; the other article links back.
  await page.goto(routes.articles());
  await page.getByRole('link', { name: title }).click();
  await expect(page).toHaveURL(article);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page.getByRole('region', { name: 'Sources' })).toContainText('Paper Before Print');
  await expect(page.getByRole('navigation', { name: 'Filed under' })).toContainText('Silk Roads');
  await expect(page.getByRole('complementary', { name: 'Connections' }).getByRole('link', { name: 'Samarkand on the Silk Roads' })).toBeVisible();
  await page.goto(routes.article('samarkand-on-the-silk-roads'));
  await expect(page.getByRole('complementary', { name: 'Connections' }).getByRole('link', { name: title })).toBeVisible();
  await page.goto(routes.category(['geography', 'silk-roads']));
  await expect(page.getByRole('link', { name: title })).toBeVisible();
});

test('drafts never appear on public pages, and the preview shows them to the admin', async ({ page }) => {
  // Seed post 4 is the canary draft.
  await page.goto(routes.home());
  await expect(page.getByText(/CANARY/)).toHaveCount(0);
  expect((await page.request.get(routes.article('canary-draft-do-not-publish'))).status()).toBe(404);
  await page.goto(adminRoutes.postPreview(4));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('CANARY-DRAFT');
  await expect(page.getByRole('note')).toContainText('Preview of the saved draft');
});

test('the dashboard is keyboard operable', async ({ page }) => {
  await page.goto(adminRoutes.posts());
  // The skip link comes first and moves focus to the content.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();

  // Create a draft without the mouse: Tab to the field, type, submit with Enter.
  await page.goto(adminRoutes.newPost());
  await page.getByLabel('Title').focus();
  await page.keyboard.type('Keyboard draft');
  await page.keyboard.press('Enter');
  await expect(notice(page)).toHaveText('Draft created.');

  // Destructive actions sit behind a disclosure that opens from the keyboard.
  const summary = page.getByText('Delete this post…');
  await summary.focus();
  await expect(summary).toBeFocused();
  await page.keyboard.press('Enter');
  const del = page.getByRole('button', { name: /Delete “Keyboard draft” permanently/ });
  await expect(del).toBeVisible();
  await del.focus();
  await page.keyboard.press('Enter');
  await expect(notice(page)).toHaveText('Post deleted.');
});

const adminPages = [
  adminRoutes.overview(),
  adminRoutes.connections(),
  adminRoutes.posts(),
  adminRoutes.newPost(),
  adminRoutes.post(1),
  adminRoutes.postNotes(1),
  `${adminRoutes.postConnections(1)}?q=a`,
  adminRoutes.postPreview(5),
  adminRoutes.sources(),
  adminRoutes.categories(),
  adminRoutes.media(),
];

for (const path of adminPages) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${path} has no WCAG 2.2 AA axe violations (${colorScheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(path);
      // Astro's dev toolbar is injected by `astro dev` only; it is not part of the dashboard.
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG_22_AA).exclude('astro-dev-toolbar').analyze();
      expect(violations.map((v) => `${v.id} (${v.nodes.length}): ${v.help} — ${v.nodes[0]?.target}`)).toEqual([]);
    });
  }
}
