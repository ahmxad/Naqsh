/**
 * Admin-only queries (posts). Never import from public pages; callers must have checked the
 * admin session server-side (Phase 7). Input shapes are validated with Zod at the HTTP boundary (src/server/).
 */
import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../client';
import { POST_STATUSES, postCategories, posts } from '../../schema';
import type { NewPost } from '../../types';
import { DomainError } from '../../../domain/errors';
import { assertSlug } from './shared';
import { categorySubtree } from '../category-subtree';

export interface PostFilters {
  status?: (typeof POST_STATUSES)[number];
  /** Posts in this category or any of its subcategories. */
  categoryId?: number;
  /** Case-insensitive (ASCII) substring of the title. */
  q?: string;
}

/** Every post, drafts included, most recently edited first. */
export function listPosts(db: Db, { status, categoryId, q }: PostFilters = {}) {
  const where: SQL[] = [];
  if (status) where.push(eq(posts.status, status));
  if (q) where.push(sql`instr(lower(${posts.title}), lower(${q})) > 0`);
  if (categoryId) where.push(sql`${posts.id} in (select ${postCategories.postId} from ${postCategories} where ${postCategories.categoryId} in (${categorySubtree(categoryId)}))`);
  return db
    .select({ id: posts.id, slug: posts.slug, title: posts.title, lang: posts.lang, status: posts.status, publishedAt: posts.publishedAt, updatedAt: posts.updatedAt })
    .from(posts)
    .where(and(...where))
    .orderBy(desc(posts.updatedAt), desc(posts.id));
}

export async function createPost(db: Db, input: Pick<NewPost, 'slug' | 'title' | 'subtitle' | 'excerpt' | 'body'>) {
  assertSlug(input.slug);
  const [post] = await db.insert(posts).values({ ...input, status: 'draft' }).returning();
  return post;
}

/** Publish now (or at `at`). Re-publishing keeps the original publication date. */
export async function publishPost(db: Db, id: number, at = new Date()) {
  const [post] = await db
    .update(posts)
    .set({ status: 'published', publishedAt: sql`coalesce(${posts.publishedAt}, ${at.getTime()})` })
    .where(eq(posts.id, id))
    .returning();
  if (!post) throw new DomainError('not_found', `Post ${id} does not exist.`);
  return post;
}

export async function unpublishPost(db: Db, id: number) {
  const [post] = await db.update(posts).set({ status: 'draft' }).where(eq(posts.id, id)).returning();
  if (!post) throw new DomainError('not_found', `Post ${id} does not exist.`);
  return post;
}

/** Deletes the post with its notes, category links and connections (cascade). Cited sources stay in the library. */
export async function deletePost(db: Db, id: number) {
  await db.delete(posts).where(eq(posts.id, id));
}

/** Replace a post's categories atomically. */
export async function setPostCategories(db: Db, postId: number, categoryIds: readonly number[]) {
  const unique = [...new Set(categoryIds)];
  await db.batch([
    db.delete(postCategories).where(eq(postCategories.postId, postId)),
    ...unique.map((categoryId) => db.insert(postCategories).values({ postId, categoryId })),
  ]);
}
