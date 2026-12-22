// Sessions, sign-in lockout and likes against a real local D1.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createMigratedDb, type TestD1 } from '../helpers/d1';
import { TEST_PASSWORD, testSecrets, turnstileAnswer } from '../helpers/auth';
import type { Db } from '../../src/db/client';
import { deleteAllSessions } from '../../src/db/queries/auth';
import { likePost, MAX_LIKES } from '../../src/server/likes';
import { LOGIN_WINDOW_MS, logIn, MAX_LOGIN_ATTEMPTS } from '../../src/server/login';
import { requireAdmin, SESSION_COOKIE, SESSION_LIMITS, startSession } from '../../src/server/session';

let d1: TestD1;
let db: Db;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ d1, db, dispose } = await createMigratedDb({ seed: true }));
});
afterAll(() => dispose());
beforeEach(async () => {
  await d1.batch(['sessions', 'login_attempts', 'likes'].map((t) => d1.prepare(`delete from ${t}`)));
});

const start = new Date('2026-12-22T10:00:00Z');
const later = (ms: number) => new Date(+start + ms);
const HOUR = 3_600_000;
const IP = '203.0.113.7';
const request = ({ token = '', method = 'GET', ip = IP, ua = 'Test' } = {}) =>
  new Request('http://localhost/admin/', { method, headers: { cookie: `a=b; ${SESSION_COOKIE}=${token}`, 'cf-connecting-ip': ip, 'user-agent': ua } });
const allowed = async (token: string, now: Date) => (await requireAdmin(db, request({ token }), now)) === null;
const rows = async (table: string) => (await d1.prepare(`select * from ${table}`).all()).results;

describe('sessions', () => {
  it('store only a hash of the token', async () => {
    const token = await startSession(db, request(), start);
    expect(await allowed(token, start)).toBe(true);
    expect(JSON.stringify(await rows('sessions'))).not.toContain(token);
  });

  it('refuse missing, malformed and forged tokens: redirect for pages, 401 for changes', async () => {
    await startSession(db, request(), start);
    for (const token of ['', 'x', 'a'.repeat(64)]) {
      expect((await requireAdmin(db, request({ token }), start))?.status).toBe(303);
      expect((await requireAdmin(db, request({ token, method: 'POST' }), start))?.status).toBe(401);
    }
  });

  it('expire when idle, and use keeps them alive', async () => {
    const token = await startSession(db, request(), start);
    expect(await allowed(token, later(11 * HOUR))).toBe(true);
    expect(await allowed(token, later(22 * HOUR))).toBe(true);
    expect(await allowed(token, later(22 * HOUR + SESSION_LIMITS.idleMs))).toBe(false);
  });

  it('expire after the absolute limit however busy they are', async () => {
    const token = await startSession(db, request(), start);
    for (let ms = 10 * HOUR; ms < SESSION_LIMITS.absoluteMs; ms += 10 * HOUR) expect(await allowed(token, later(ms))).toBe(true);
    expect(await allowed(token, later(SESSION_LIMITS.absoluteMs))).toBe(false);
  });

  it('are replaced on a new sign-in, and all end at once on "sign out everywhere"', async () => {
    const first = await startSession(db, request(), start);
    const other = await startSession(db, request(), start);
    const second = await startSession(db, request({ token: first }), start);
    expect([await allowed(first, start), await allowed(other, start), await allowed(second, start)]).toEqual([false, true, true]);
    await deleteAllSessions(db);
    expect([await allowed(other, start), await allowed(second, start)]).toEqual([false, false]);
  });
});

describe('sign-in', () => {
  const attempt = (password: string, { ip = IP, now = start, human = true } = {}) =>
    logIn(db, testSecrets, request({ ip }), { password, 'cf-turnstile-response': 't' }, turnstileAnswer(human), now);

  it('accepts the password and stores no IP address', async () => {
    await expect(attempt('wrong')).rejects.toMatchObject({ code: 'login_failed' });
    expect(JSON.stringify(await rows('login_attempts'))).not.toContain(IP);
    expect(await allowed(await attempt(TEST_PASSWORD), start)).toBe(true);
    expect(await rows('login_attempts')).toEqual([]);
  });

  it('needs Turnstile and configured secrets', async () => {
    await expect(attempt(TEST_PASSWORD, { human: false })).rejects.toMatchObject({ code: 'verification_failed' });
    for (const missing of ['ADMIN_PASSWORD_HASH', 'HASH_SECRET', 'TURNSTILE_SECRET_KEY']) {
      const secrets = { ...testSecrets, [missing]: undefined };
      await expect(logIn(db, secrets, request(), { password: TEST_PASSWORD, 'cf-turnstile-response': 't' }, turnstileAnswer(true), start)).rejects.toMatchObject({ code: 'not_configured' });
    }
    expect(await rows('sessions')).toEqual([]);
  });

  it('locks one address out after parallel guesses, not others, and lets it back in later', async () => {
    const guesses = await Promise.allSettled(Array.from({ length: 20 }, () => attempt('wrong')));
    const codes = guesses.map((g) => (g as PromiseRejectedResult).reason.code);
    expect(codes.filter((c) => c === 'login_failed')).toHaveLength(MAX_LOGIN_ATTEMPTS);
    expect(codes.filter((c) => c === 'rate_limited')).toHaveLength(20 - MAX_LOGIN_ATTEMPTS);
    await expect(attempt(TEST_PASSWORD)).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(attempt(TEST_PASSWORD, { ip: '203.0.113.8' })).resolves.toBeTruthy();
    await expect(attempt(TEST_PASSWORD, { now: later(LOGIN_WINDOW_MS) })).resolves.toBeTruthy();
  });
});

describe('likes', () => {
  const SLUG = 'house-of-wisdom-in-abbasid-baghdad';
  const like = ({ slug = SLUG, ip = IP, ua = 'Test', now = start, human = true } = {}) =>
    likePost(db, testSecrets, request({ ip, ua }), slug, 't', turnstileAnswer(human), now);

  it('count once per reader and day, without touching the edit date', async () => {
    const editDate = () => d1.prepare('select updated_at from posts where slug = ?').bind(SLUG).first('updated_at');
    const before = await editDate();
    await Promise.all([like(), like()]);
    expect(await like()).toBe(1);
    expect(await like({ ip: '203.0.113.8' })).toBe(2);
    expect(await like({ now: later(24 * HOUR) })).toBe(3);
    expect(await editDate()).toBe(before);
  });

  it('store no IP address or browser name', async () => {
    await like({ ua: 'Mozilla/5.0 Distinctive' });
    expect(JSON.stringify(await rows('likes'))).not.toMatch(/203\.0\.113|Distinctive/);
  });

  it('limit each address even when the browser name changes', async () => {
    const results = await Promise.allSettled(Array.from({ length: MAX_LIKES + 5 }, (_, i) => like({ ua: `Test ${i}` })));
    expect(results.filter((r) => r.status === 'rejected').map((r) => r.reason.code)).toEqual(Array(5).fill('rate_limited'));
    expect(await rows('likes')).toHaveLength(MAX_LIKES);
    expect(await like({ ip: '203.0.113.8' })).toBe(MAX_LIKES + 1);
  });

  it('refuse drafts, unknown articles and failed checks', async () => {
    await expect(like({ slug: 'canary-draft-do-not-publish' })).rejects.toMatchObject({ code: 'not_found' });
    await expect(like({ slug: 'nope' })).rejects.toMatchObject({ code: 'not_found' });
    await expect(like({ human: false })).rejects.toMatchObject({ code: 'verification_failed' });
    expect(await rows('likes')).toEqual([]);
  });
});
