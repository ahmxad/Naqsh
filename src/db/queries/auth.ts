/** Sessions and sign-in attempts. The only queries that run before the admin session is known; used by src/server only. */
import { and, eq, gt, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../client';
import { loginAttempts, sessions } from '../schema';

export interface SessionLimits {
  idleMs: number;
  absoluteMs: number;
}

/** Store a new session; also drops the session it replaces and any that have expired. */
export async function createSession(db: Db, tokenHash: string, replacedHash: string | null, { idleMs, absoluteMs }: SessionLimits, now: Date) {
  const expired = or(lte(sessions.createdAt, new Date(+now - absoluteMs)), lte(sessions.lastSeenAt, new Date(+now - idleMs)));
  await db.batch([
    db.delete(sessions).where(replacedHash ? or(expired, eq(sessions.tokenHash, replacedHash)) : expired),
    db.insert(sessions).values({ tokenHash, createdAt: now, lastSeenAt: now }),
  ]);
}

/** Whether the session exists and is within both limits. Records use at most once per `touchMs`, to save writes. */
export async function useSession(db: Db, tokenHash: string, { idleMs, absoluteMs }: SessionLimits, touchMs: number, now: Date): Promise<boolean> {
  const [session] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.createdAt, new Date(+now - absoluteMs)), gt(sessions.lastSeenAt, new Date(+now - idleMs))));
  if (!session) return false;
  if (+now - +session.lastSeenAt >= touchMs) await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.tokenHash, tokenHash));
  return true;
}

export const deleteSession = (db: Db, tokenHash: string) => db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
export const deleteAllSessions = (db: Db) => db.delete(sessions);

/** Record a sign-in attempt unless the address already used up its attempts. One statement, so parallel guesses can't slip past. */
export async function reserveLoginAttempt(db: Db, ipHash: string, limit: number, windowMs: number, now: Date): Promise<boolean> {
  const since = +now - windowMs;
  await db.delete(loginAttempts).where(lte(loginAttempts.createdAt, new Date(since)));
  const { meta } = await db.run(sql`
    insert into login_attempts (ip_hash, created_at)
    select ${ipHash}, ${+now}
    where (select count(*) from login_attempts where ip_hash = ${ipHash} and created_at > ${since}) < ${limit}`);
  return meta.changes === 1;
}

export const clearLoginAttempts = (db: Db, ipHash: string) => db.delete(loginAttempts).where(eq(loginAttempts.ipHash, ipHash));
