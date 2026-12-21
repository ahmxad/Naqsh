/**
 * Admin-only queries (posts). Never import from public pages; callers must have checked the
 * admin session server-side (Phase 7). Input shapes are validated with Zod at the HTTP boundary (src/server/).
 */
import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../client';
import { media, notes, POST_STATUSES, postCategories, posts, sources } from '../../schema';
import type { NewPost } from '../../types';
import { DomainError } from '../../../domain/errors';
import { assertSlug, onConstraint, type ConstraintRule } from './shared';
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

const duplicateSlug = (slug: string): ConstraintRule => ['UNIQUE', 'duplicate_slug', `Another post already uses the slug "${slug}".`];

export async function createPost(db: Db, input: Pick<NewPost, 'slug' | 'title' | 'subtitle' | 'excerpt' | 'body' | 'lang'>) {
  assertSlug(input.slug);
  const [post] = await onConstraint(() => db.insert(posts).values({ ...input, status: 'draft' }).returning(), duplicateSlug(input.slug));
  return post;
}

/** Any post (drafts included) with its category ids, notes (with cited sources) and cover image, or null. */
export async function getPost(db: Db, id: number) {
  const [post] = await db.select().from(posts).where(eq(posts.id, id));
  if (!post) return null;
  // Not db.batch for joined reads (CLAUDE.md → Database rules).
  const [cats, postNotes, cover] = await Promise.all([
    db.select({ categoryId: postCategories.categoryId }).from(postCategories).where(eq(postCategories.postId, id)),
    db.select({ note: notes, source: sources }).from(notes).leftJoin(sources, eq(notes.sourceId, sources.id)).where(eq(notes.postId, id)).orderBy(asc(notes.id)),
    post.coverMediaId === null ? [] : db.select().from(media).where(eq(media.id, post.coverMediaId)),
  ]);
  return { post, categoryIds: cats.map((c) => c.categoryId), notes: postNotes, cover: cover[0] ?? null };
}

export type PostFields = Pick<
  NewPost,
  'title' | 'slug' | 'subtitle' | 'excerpt' | 'body' | 'lang' | 'publishedAt' | 'coverMediaId' | 'coverStyle' | 'layout' | 'accent' | 'theme'
>;

/** Save a post's editable fields and its categories in one transaction. Status changes go through publish/unpublish. */
export async function savePost(db: Db, id: number, fields: PostFields, categoryIds: readonly number[]) {
  assertSlug(fields.slug);
  const [current] = await db.select({ status: posts.status }).from(posts).where(eq(posts.id, id));
  if (!current) throw new DomainError('not_found', `Post ${id} does not exist.`);
  if (current.status === 'published' && !fields.publishedAt) {
    throw new DomainError('missing_publication_date', 'A published post needs a publication date. Unpublish it first to clear the date.');
  }
  await onConstraint(
    () =>
      db.batch([
        db.update(posts).set(fields).where(eq(posts.id, id)),
        db.delete(postCategories).where(eq(postCategories.postId, id)),
        ...[...new Set(categoryIds)].map((categoryId) => db.insert(postCategories).values({ postId: id, categoryId })),
      ]),
    duplicateSlug(fields.slug),
    ['FOREIGN KEY', 'not_found', 'A chosen category or cover image no longer exists.'],
  );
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
