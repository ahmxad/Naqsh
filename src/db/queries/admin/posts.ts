/**
 * Admin-only queries (posts). Never import from public pages; callers must have checked the
 * admin session server-side (Phase 7). Input shapes are validated with Zod at the HTTP boundary (src/server/).
 */
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../../client';
import { postCategories, posts } from '../../schema';
import type { NewPost } from '../../types';
import { DomainError } from '../../../domain/errors';
import { assertSlug } from './shared';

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
