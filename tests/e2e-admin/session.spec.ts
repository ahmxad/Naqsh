// Sign-in page and sign-out. Each test signs in for itself, so the shared session survives.
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { adminRoutes } from '../../src/config/routes';
import { stubTurnstile, TEST_PASSWORD } from '../helpers/auth';

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(({ page }) => stubTurnstile(page));

async function submit(page: Page, password: string) {
  await page.goto(adminRoutes.login());
  await expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('a wrong password is refused, and signing out ends the session', async ({ page }) => {
  await submit(page, 'wrong');
  await expect(page.getByRole('alert')).toHaveText('That password is not right.');
  await expect(page.getByLabel('Password')).toHaveValue('');
  await submit(page, TEST_PASSWORD);
  await expect(page.getByRole('status')).toHaveText('Signed in.');
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL(adminRoutes.login());
  await page.goto(adminRoutes.posts());
  await expect(page).toHaveURL(adminRoutes.login());
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the sign-in page has no WCAG 2.2 AA axe violations (${colorScheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(adminRoutes.login());
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).exclude('astro-dev-toolbar').analyze();
    expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
}
