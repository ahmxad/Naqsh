// The dashboard has no login until Phase 7, so a production build must not serve it at all.
import { expect, test } from '@playwright/test';
import { adminRoutes } from '../../src/config/routes';

test('a production build answers every admin path with 404', async ({ request }) => {
  for (const path of ['/admin', adminRoutes.posts(), adminRoutes.post(1), adminRoutes.sources(), '/admin/does-not-exist']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  expect((await request.post(adminRoutes.newPost(), { form: { intent: 'create', title: 'x' } })).status()).toBe(404);
  expect((await request.post(adminRoutes.rebuild(), { form: { back: '/admin/' } })).status()).toBe(404);
});
