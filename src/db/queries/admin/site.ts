/**
 * Admin-only queries (site rebuild status and content overview). Never import from public pages; callers must have checked the
 * admin session server-side.
 */
import { count, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { Db } from '../../client';
import { categories, media, postCategories, posts, relations, siteStatus, sources } from '../../schema';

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

/** How much of everything there is, for the dashboard's navigation and overview. */
export async function countContent(db: Db) {
  const all = (table: SQLiteTable) => sql<number>`(select count(*) from ${table})`;
  const [row] = await db
    .select({
      posts: count(),
      drafts: sql<number>`count(case when ${posts.status} = 'draft' then 1 end)`,
      connections: all(relations),
      sources: all(sources),
      categories: all(categories),
      images: all(media),
    })
    .from(posts);
  return row;
}

/** Every post with the finishing touches it still lacks, most recently edited first. */
export async function listUnfinished(db: Db) {
  const lacks = (condition: SQL) => sql<number>`(${condition})`;
  const rows = await db
    .select({
      id: posts.id,
      title: posts.title,
      lang: posts.lang,
      status: posts.status,
      updatedAt: posts.updatedAt,
      excerpt: lacks(sql`coalesce(${posts.excerpt}, '') = ''`),
      cover: lacks(sql`${posts.coverMediaId} is null`),
      category: lacks(sql`not exists (select 1 from ${postCategories} where ${postCategories.postId} = ${posts.id})`),
      connection: lacks(sql`not exists (select 1 from ${relations} where ${posts.id} in (${relations.fromPostId}, ${relations.toPostId}))`),
    })
    .from(posts)
    .orderBy(desc(posts.updatedAt), desc(posts.id));
  return rows.map(({ excerpt, cover, category, connection, ...post }) => ({
    ...post,
    missing: Object.entries({ excerpt, 'cover image': cover, category, connection }).flatMap(([name, lacking]) => (lacking ? [name] : [])),
  }));
}
