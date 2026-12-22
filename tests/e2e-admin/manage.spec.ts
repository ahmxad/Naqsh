// The library pages outside the writing journey: categories, sources, media (astro dev, fresh seed).
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { adminRoutes } from '../../src/config/routes';

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('astro-dev-toolbar').analyze();
  expect(violations.map((v) => `${v.id}: ${v.help} — ${v.nodes[0]?.target}`)).toEqual([]);
}

test('categories: create under a parent, reorder, refuse to delete one in use, delete', async ({ page }) => {
  await page.goto(adminRoutes.categories());
  const create = page.getByRole('region', { name: 'New category' });
  for (const name of ['Umayyad Caliphate', 'Fatimid Caliphate']) {
    await create.getByLabel('Name', { exact: true }).fill(name);
    await create.getByLabel('Parent').selectOption({ label: '— Islamic World' });
    await create.getByRole('button', { name: 'Create category' }).click();
    await expect(page.getByRole('status')).toHaveText('Category created.');
  }
  const names = page.locator('.tree .name');
  const order = async () => (await names.allInnerTexts()).filter((name) => /Umayyad|Fatimid/.test(name)).map((name) => name.split(' ')[0]);
  expect(await order()).toEqual(['Fatimid', 'Umayyad']);
  await page.getByRole('button', { name: 'Move Umayyad Caliphate up' }).click();
  await expect(page.getByRole('status')).toHaveText('Order changed.');
  expect(await order()).toEqual(['Umayyad', 'Fatimid']);

  // By keyboard: astro dev's toolbar covers the bottom of the page, where a click would land.
  await page.getByText('Edit or move Silk Roads…').press('Enter');
  await page.getByText('Delete Silk Roads…').press('Enter');
  await page.getByRole('button', { name: 'Delete “Silk Roads” permanently' }).press('Enter');
  await expect(page.getByRole('alert')).toContainText('still has subcategories or posts');

  await page.getByText('Edit or move Fatimid Caliphate…').press('Enter');
  await page.getByText('Delete Fatimid Caliphate…').press('Enter');
  await page.getByRole('button', { name: 'Delete “Fatimid Caliphate” permanently' }).press('Enter');
  await expect(page.getByRole('status')).toHaveText('Category deleted.');
  expect(await order()).toEqual(['Umayyad']);
});

test('sources: a script link is refused without losing the form, then the source is saved and edited', async ({ page }) => {
  await page.goto(adminRoutes.sources());
  await page.getByRole('radio', { name: /Primary/ }).check();
  await page.getByLabel('Title').fill('Tārīkh al-Rusul wa-l-Mulūk');
  // A valid URL to the browser's own check, so this reaches the server's.
  await page.getByLabel(/^Link/).fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Add source' }).click();
  await expect(page.getByRole('alert')).toContainText('url');
  await expect(page.getByLabel('Title')).toHaveValue('Tārīkh al-Rusul wa-l-Mulūk');
  await expectAccessible(page);

  await page.getByLabel(/^Link/).fill('https://example.org/tabari');
  await page.getByRole('button', { name: 'Add source' }).click();
  await expect(page.getByRole('status')).toHaveText('Source added.');
  await page.getByRole('link', { name: 'Edit Tārīkh al-Rusul wa-l-Mulūk' }).click();
  await page.getByLabel('Authors').fill('al-Ṭabarī');
  await page.getByRole('button', { name: 'Save source' }).click();
  await expect(page.getByRole('status')).toHaveText('Source saved.');
  await expect(page.getByRole('row', { name: /al-Ṭabarī\. Tārīkh/ })).toBeVisible();
  // Only a source that no note cites yet can be deleted, and none in the seed is like that.
  await expectAccessible(page);
});

test('media: alt text can be changed but not emptied, and uploads need a token', async ({ page }) => {
  await page.goto(adminRoutes.media());
  await expect(page.getByRole('button', { name: 'Upload and commit' })).toBeDisabled();
  const alt = page.getByRole('region', { name: /^Library/ }).getByLabel('Alt text').first();
  const save = page.getByRole('button', { name: 'Save alt text' }).first();
  await alt.fill('   ');
  await save.click();
  await expect(page.getByRole('alert')).toContainText('alt');
  await alt.fill('A lattice of eight-pointed stars');
  await save.click();
  await expect(page.getByRole('status')).toHaveText('Alt text saved.');
  await expect(alt).toHaveValue('A lattice of eight-pointed stars');
});
