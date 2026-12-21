/**
 * Reader-facing queries. Every query here filters on `isPublished`: drafts never leave the
 * database through this module (enforced by tests/integration/draft-isolation.test.ts).
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../client';
import { categories, notes, postCategories, posts, sources } from '../schema';

const isPublished = eq(posts.status, 'published');

const postSummary = {
  id: posts.id,
  slug: posts.slug,
  title: posts.title,
  subtitle: posts.subtitle,
  excerpt: posts.excerpt,
  publishedAt: posts.publishedAt,
  updatedAt: posts.updatedAt,
};

const categoryFields = {
  id: categories.id,
  parentId: categories.parentId,
  slug: categories.slug,
  name: categories.name,
  description: categories.description,
  sortOrder: categories.sortOrder,
};

export function listPublishedPosts(db: Db, { limit = 20, offset = 0 } = {}) {
  return db.select(postSummary).from(posts).where(isPublished).orderBy(desc(posts.publishedAt), desc(posts.id)).limit(limit).offset(offset);
}

/** A published post with its notes (and cited sources) and categories, or null. */
export async function getPublishedPost(db: Db, slug: string) {
  const [post] = await db.select().from(posts).where(and(isPublished, eq(posts.slug, slug))).limit(1);
  if (!post) return null;
  // Not db.batch: drizzle-orm 0.45.4's D1 batch mis-maps joined columns that share names (e.g. id, created_at).
  const [postNotes, postCats] = await Promise.all([
    db
      .select({ note: notes, source: sources })
      .from(notes)
      .leftJoin(sources, eq(notes.sourceId, sources.id))
      .where(eq(notes.postId, post.id))
      .orderBy(asc(notes.id)),
    db
      .select(categoryFields)
      .from(postCategories)
      .innerJoin(categories, eq(postCategories.categoryId, categories.id))
      .where(eq(postCategories.postId, post.id)),
  ]);
  return { post, notes: postNotes, categories: postCats };
}

/** The whole taxonomy as flat rows; build trees and breadcrumbs with src/domain/category-tree. */
export function listCategories(db: Db) {
  return db.select(categoryFields).from(categories);
}

/** Published posts in a category and all of its descendants, newest first. */
export function listPublishedPostsInCategory(db: Db, categoryId: number, { limit = 20, offset = 0 } = {}) {
  // UNION (not UNION ALL) also stops recursion if a cycle ever slipped in.
  const subtree = sql`with recursive subtree(id) as (
      select ${categoryId}
      union
      select c.id from ${categories} c join subtree s on c.parent_id = s.id
    ) select id from subtree`;
  return db
    .selectDistinct(postSummary)
    .from(posts)
    .innerJoin(postCategories, eq(postCategories.postId, posts.id))
    .where(and(isPublished, sql`${postCategories.categoryId} in (${subtree})`))
    .orderBy(desc(posts.publishedAt), desc(posts.id))
    .limit(limit)
    .offset(offset);
}
