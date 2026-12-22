/** Fixed credentials for tests: public values that protect nothing. Regenerate with `npm run admin:password`. */
import { createHmac } from 'node:crypto';
import type { Page } from '@playwright/test';

export const TEST_PASSWORD = 'test-only-password';
const HASH_SECRET = 'test-only-hash-secret';

export const testSecrets = {
  HASH_SECRET,
  // Computed with Node's crypto, independently of src/server/crypto.ts.
  ADMIN_PASSWORD_HASH: createHmac('sha256', HASH_SECRET).update(`admin-password\n${TEST_PASSWORD}`).digest('hex'),
  // Cloudflare's published always-passes test secret.
  TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
};

/** The only token Cloudflare's test keys produce. */
export const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

/** Browser state saved by tests/e2e-admin/login.setup.ts. */
export const ADMIN_STATE = 'test-results/.auth/admin.json';

/** Stands in for Cloudflare's siteverify endpoint. */
export const turnstileAnswer = (success: boolean) => (async () => Response.json({ success })) as unknown as typeof fetch;

/**
 * Replaces Turnstile's browser script, so a slow network can't fail a test. The server still checks the token with
 * Cloudflare. Covers both uses: the sign-in form's automatic widget and the like button's render call.
 */
export const stubTurnstile = (page: Page) =>
  page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `
        window.turnstile = { render: (el, o) => { setTimeout(() => o.callback('${DUMMY_TOKEN}')); return '1'; }, remove() {} };
        for (const el of document.querySelectorAll('.cf-turnstile')) {
          el.append(Object.assign(document.createElement('input'), { type: 'hidden', name: 'cf-turnstile-response', value: '${DUMMY_TOKEN}' }));
        }`,
    }),
  );
