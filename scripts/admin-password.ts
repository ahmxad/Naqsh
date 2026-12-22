/**
 * Generate the admin password and the secrets that go with it (ADR-002): npm run admin:password
 * Prints only; nothing is saved. Run it again to replace a lost password.
 */
import { keyedHash, PASSWORD_PURPOSE, randomToken } from '../src/server/crypto.ts';

const password = randomToken();
const secret = randomToken();
console.log(`Admin password (save it in your password manager; it is not shown again):

  ${password}

Local development: put these lines in .dev.vars, then restart npm run dev.
Production: set your own two as Cloudflare secrets, with the secret key of your real Turnstile widget.

ADMIN_PASSWORD_HASH=${await keyedHash(secret, PASSWORD_PURPOSE, password)}
HASH_SECRET=${secret}
# Cloudflare's always-passes test key, for local use only:
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA`);
