// Signs in through the form once; the admin project reuses the session.
import { expect, test } from '@playwright/test';
import { adminRoutes } from '../../src/config/routes';
import { ADMIN_STATE, stubTurnstile, TEST_PASSWORD } from '../helpers/auth';

test('sign in', async ({ page }) => {
  await stubTurnstile(page);
  await page.goto(adminRoutes.sources());
  await expect(page).toHaveURL(adminRoutes.login());
  await expect(page.locator('[name="cf-turnstile-response"]')).toHaveValue(/.+/);
  await page.getByLabel('Password').fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('status')).toHaveText('Signed in.');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Overview');
  await page.context().storageState({ path: ADMIN_STATE });
});
