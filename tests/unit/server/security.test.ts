import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { keyedHash, matchesKeyedHash, randomToken } from '../../../src/server/crypto';
import { securityHeaders } from '../../../src/server/security-headers';
import { verifyTurnstile } from '../../../src/server/turnstile';
import { turnstileAnswer } from '../../helpers/auth';

describe('keyed hashes', () => {
  it('match only the same secret, purpose and value', async () => {
    const hash = await keyedHash('secret', 'p', 'value');
    expect(await matchesKeyedHash('secret', 'p', 'value', hash)).toBe(true);
    for (const [secret, purpose, value] of [['other', 'p', 'value'], ['secret', 'q', 'value'], ['secret', 'p', 'valuE']]) {
      expect(await matchesKeyedHash(secret, purpose, value, hash)).toBe(false);
    }
    for (const bad of ['', 'zz', hash.slice(2)]) expect(await matchesKeyedHash('secret', 'p', 'value', bad)).toBe(false);
  });

  it('random tokens are 256 bits of hex', () => {
    expect(randomToken()).toMatch(/^[0-9a-f]{64}$/);
    expect(randomToken()).not.toBe(randomToken());
  });
});

describe('Turnstile', () => {
  it('fails closed', async () => {
    await expect(verifyTurnstile('s', 't', turnstileAnswer(true))).resolves.toBeUndefined();
    await expect(verifyTurnstile('s', 't', turnstileAnswer(false))).rejects.toMatchObject({ code: 'verification_failed' });
    await expect(verifyTurnstile(undefined, 't', turnstileAnswer(true))).rejects.toMatchObject({ code: 'not_configured' });
    const outage = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
    await expect(verifyTurnstile('s', 't', outage)).rejects.toMatchObject({ code: 'verification_failed' });
  });
});

it('public/_headers sends the same security headers as the Worker', () => {
  const lines = readFileSync('public/_headers', 'utf8').split('\n').filter((l) => l && !l.startsWith('#'));
  expect(lines).toEqual(['/*', ...Object.entries(securityHeaders).map(([name, value]) => `  ${name}: ${value}`)]);
});

describe('every admin page and endpoint checks the session itself, not only the middleware', () => {
  const files = readdirSync('src/pages/admin', { recursive: true, encoding: 'utf8' }).filter((f) => /\.(astro|ts)$/.test(f) && f !== 'login.astro');
  it.each(files)('%s', (file) => {
    const source = readFileSync(join('src/pages/admin', file), 'utf8');
    const check = /const denied = await requireAdmin\(db, (?:Astro\.)?request\);\s+if \(denied\) return denied;/.exec(source);
    expect(check).not.toBeNull();
    // Nothing is read or handled before the check.
    expect(source.slice(0, check!.index)).not.toMatch(/await |handlePost\(/);
  });
});
