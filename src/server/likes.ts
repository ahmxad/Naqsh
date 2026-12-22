/**
 * Anonymous likes. A reader is a keyed hash of address, browser and day: no IP is stored, hashes from different
 * days can't be linked without HASH_SECRET, and the same reader may like an article again on another day.
 */
import { z } from 'zod';
import type { Db } from '../db/client';
import { addLike } from '../db/queries/likes';
import { getPublishedLikeCount } from '../db/queries/public';
import { DomainError } from '../domain/errors';
import { rateLimitAddress } from '../domain/ip';
import { keyedHash } from './crypto';
import { clientIp } from './login';
import { verifyTurnstile } from './turnstile';

/** Per address, across all articles. Generous because schools and offices share one address. */
export const MAX_LIKES = 30;
export const LIKES_WINDOW_MS = 60 * 60_000;

export const likeSchema = z.object({ token: z.string().min(1).max(2048) });

export async function likeCount(db: Db, slug: string): Promise<number> {
  const count = await getPublishedLikeCount(db, slug);
  if (count === null) throw new DomainError('not_found', 'There is no such article.');
  return count;
}

/** Record a like and return the new count. Liking twice is not an error; it just doesn't count again. */
export async function likePost(
  db: Db,
  secrets: { HASH_SECRET?: string; TURNSTILE_SECRET_KEY?: string },
  request: Request,
  slug: string,
  token: string,
  fetchFn: typeof fetch = fetch,
  now = new Date(),
): Promise<number> {
  if (!secrets.HASH_SECRET) throw new DomainError('not_configured', 'HASH_SECRET is not set (see README).');
  await likeCount(db, slug);
  await verifyTurnstile(secrets.TURNSTILE_SECRET_KEY, token, fetchFn);
  const day = now.toISOString().slice(0, 10);
  const address = rateLimitAddress(clientIp(request));
  const [voterHash, ipHash] = await Promise.all([
    keyedHash(secrets.HASH_SECRET, `like-voter ${day}`, `${address}\n${request.headers.get('user-agent') ?? ''}`),
    keyedHash(secrets.HASH_SECRET, `like-ip ${day}`, address),
  ]);
  if ((await addLike(db, { slug, voterHash, ipHash }, MAX_LIKES, LIKES_WINDOW_MS, now)) === 'limited') {
    throw new DomainError('rate_limited', 'Too many likes from this connection. Please try again later.');
  }
  return likeCount(db, slug);
}
