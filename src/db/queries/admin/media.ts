/**
 * Admin-only queries (media library). Never import from public pages; callers must have checked the
 * admin session server-side (Phase 7). Input shapes are validated with Zod at the HTTP boundary (src/server/).
 */
import { count, desc, eq } from 'drizzle-orm';
import type { Db } from '../../client';
import { media, posts } from '../../schema';
import { DomainError } from '../../../domain/errors';
import { onConstraint } from './shared';

/** The library, newest first, with how many posts use each image as their cover. */
export function listMedia(db: Db) {
  return db
    .select({ media, coverUses: count(posts.id) })
    .from(media)
    .leftJoin(posts, eq(posts.coverMediaId, media.id))
    .groupBy(media.id)
    .orderBy(desc(media.createdAt), desc(media.id));
}

export async function findMediaByPath(db: Db, path: string) {
  const [row] = await db.select().from(media).where(eq(media.path, path));
  return row ?? null;
}

function assertAlt(alt: string) {
  if (!alt.trim()) throw new DomainError('missing_alt', 'Describe the image in its alt text.');
}

export async function createMedia(db: Db, input: { path: string; alt: string }) {
  assertAlt(input.alt);
  const [row] = await onConstraint(() => db.insert(media).values(input).returning(), ['UNIQUE', 'duplicate_media', 'This image is already in the library.']);
  return row;
}

export async function updateMediaAlt(db: Db, id: number, alt: string) {
  assertAlt(alt);
  const [row] = await db.update(media).set({ alt }).where(eq(media.id, id)).returning();
  if (!row) throw new DomainError('not_found', `Image ${id} does not exist.`);
  return row;
}

/** Removes the library entry; posts using it as a cover lose the cover (set null). The file stays in the repository. */
export async function deleteMedia(db: Db, id: number) {
  await db.delete(media).where(eq(media.id, id));
}
