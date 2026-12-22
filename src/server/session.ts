/** Admin sessions (ADR-002): a random token in a cookie, its hash in D1. */
import type { AstroCookies } from 'astro';
import { adminRoutes } from '../config/routes';
import type { Db } from '../db/client';
import { createSession, useSession, type SessionLimits } from '../db/queries/auth';
import { randomToken, sha256 } from './crypto';

/** The __Host- prefix makes browsers insist on Secure, Path=/ and no Domain. */
export const SESSION_COOKIE = '__Host-naqsh_session';
const MINUTE = 60_000;
export const SESSION_LIMITS: SessionLimits = { idleMs: 12 * 60 * MINUTE, absoluteMs: 7 * 24 * 60 * MINUTE };
const TOUCH_MS = 5 * MINUTE;

const cookiePattern = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([0-9a-f]{64})(?:;|$)`);

/** Hash of the session token the request carries, or null. */
export async function sessionHash(request: Request): Promise<string | null> {
  const token = cookiePattern.exec(request.headers.get('cookie') ?? '')?.[1];
  return token ? sha256(token) : null;
}

/** Start a session under a new token, ending the one this browser had. Returns the token for the cookie. */
export async function startSession(db: Db, request: Request, now = new Date()): Promise<string> {
  const token = randomToken();
  await createSession(db, await sha256(token), await sessionHash(request), SESSION_LIMITS, now);
  return token;
}

const cookieOptions = { httpOnly: true, secure: true, sameSite: 'strict', path: '/' } as const;
export const setSessionCookie = (cookies: AstroCookies, token: string) => cookies.set(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_LIMITS.absoluteMs / 1000 });
export const clearSessionCookie = (cookies: AstroCookies) => cookies.delete(SESSION_COOKIE, cookieOptions);

/**
 * Null when the request carries a valid admin session, otherwise the response to send instead.
 * Called by the middleware and again by every admin page and endpoint, so neither is the only guard.
 */
export async function requireAdmin(db: Db, request: Request, now = new Date()): Promise<Response | null> {
  const hash = await sessionHash(request);
  if (hash && (await useSession(db, hash, SESSION_LIMITS, TOUCH_MS, now))) return null;
  if (request.method === 'GET' || request.method === 'HEAD') return new Response(null, { status: 303, headers: { Location: adminRoutes.login() } });
  // Not a redirect: that would silently drop what was typed.
  return new Response(`You are signed out, so nothing was saved. Sign in at ${adminRoutes.login()} in another tab, then come back to this one and submit again.`, {
    status: 401,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
