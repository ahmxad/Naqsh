/** Admin sign-in (ADR-002): Turnstile, then a per-address limit, then the password. */
import { z } from 'zod';
import type { Db } from '../db/client';
import { clearLoginAttempts, reserveLoginAttempt } from '../db/queries/auth';
import { DomainError } from '../domain/errors';
import { rateLimitAddress } from '../domain/ip';
import { keyedHash, matchesKeyedHash, PASSWORD_PURPOSE } from './crypto';
import { startSession } from './session';
import { verifyTurnstile } from './turnstile';

/** Name of the field the Turnstile widget adds to its form. */
const TURNSTILE_FIELD = 'cf-turnstile-response';

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_WINDOW_MS = 15 * 60_000;

export const loginSchema = z.object({ password: z.string().min(1, 'is required').max(200), [TURNSTILE_FIELD]: z.string().max(2048).default('') });

export interface LoginSecrets {
  ADMIN_PASSWORD_HASH?: string;
  HASH_SECRET?: string;
  TURNSTILE_SECRET_KEY?: string;
}

/** Returns the new session's token, or throws a DomainError explaining why not. */
export async function logIn(db: Db, secrets: LoginSecrets, request: Request, input: z.output<typeof loginSchema>, fetchFn: typeof fetch = fetch, now = new Date()) {
  const { ADMIN_PASSWORD_HASH, HASH_SECRET, TURNSTILE_SECRET_KEY } = secrets;
  if (!ADMIN_PASSWORD_HASH || !HASH_SECRET) throw new DomainError('not_configured', 'Sign-in is not configured: run npm run admin:password (see README).');
  await verifyTurnstile(TURNSTILE_SECRET_KEY, input[TURNSTILE_FIELD], fetchFn);
  const ipHash = await keyedHash(HASH_SECRET, 'login-ip', rateLimitAddress(clientIp(request)));
  if (!(await reserveLoginAttempt(db, ipHash, MAX_LOGIN_ATTEMPTS, LOGIN_WINDOW_MS, now))) {
    throw new DomainError('rate_limited', 'Too many attempts. Wait 15 minutes, then try again.');
  }
  if (!(await matchesKeyedHash(HASH_SECRET, PASSWORD_PURPOSE, input.password, ADMIN_PASSWORD_HASH))) {
    throw new DomainError('login_failed', 'That password is not right.');
  }
  await clearLoginAttempts(db, ipHash);
  return startSession(db, request, now);
}

/** Cloudflare sets this header itself, overwriting anything the client sent. Requests without it share one bucket. */
export const clientIp = (request: Request) => request.headers.get('cf-connecting-ip') ?? 'unknown';
