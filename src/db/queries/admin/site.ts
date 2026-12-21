/**
 * Admin-only queries (site rebuild status). Never import from public pages; callers must have checked the
 * admin session server-side (Phase 7).
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../client';
import { siteStatus } from '../../schema';

/** Upsert into the single status row, so no seed row is needed. */
const touch = (db: Db, column: 'contentChangedAt' | 'rebuildRequestedAt', at: Date) =>
  db.insert(siteStatus).values({ id: 1, [column]: at }).onConflictDoUpdate({ target: siteStatus.id, set: { [column]: at } });

export const markContentChanged = (db: Db, at = new Date()) => touch(db, 'contentChangedAt', at);
export const markRebuildRequested = (db: Db, at = new Date()) => touch(db, 'rebuildRequestedAt', at);

/** Whether admin edits happened since the last rebuild request (the public site may be behind). */
export async function getSiteStatus(db: Db) {
  const [row] = await db.select().from(siteStatus).where(eq(siteStatus.id, 1));
  const changed = row?.contentChangedAt ?? null;
  const requested = row?.rebuildRequestedAt ?? null;
  return { changed, requested, pending: changed !== null && (requested === null || changed > requested) };
}
