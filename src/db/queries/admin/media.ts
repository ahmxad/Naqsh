/**
 * Admin-only queries (media library). Never import from public pages; callers must have checked the
 * admin session server-side (Phase 7). Input shapes are validated with Zod at the HTTP boundary (src/server/).
 */
import { desc } from 'drizzle-orm';
import type { Db } from '../../client';
import { media } from '../../schema';

/** The library, newest first. */
export function listMedia(db: Db) {
  return db.select().from(media).orderBy(desc(media.createdAt), desc(media.id));
}
