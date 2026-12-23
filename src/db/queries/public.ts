/**
 * Reader-facing queries. Every query here filters on `isPublished`: drafts never leave the
 * database through this module (enforced by tests/privacy/draft-isolation.test.ts).
 */
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { alias, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import type { Db } from '../client';
import { categorySubtree } from './category-subtree';
import { graphRows } from './graph';
import { categories, media, notes, postCategories, posts, relations, relationTypes, sources } from '../schema';

const isPublished = eq(posts.status, 'published');

const postSummary = {
  id: posts.id,
  slug: posts.slug,
  title: posts.title,
  subtitle: posts.subtitle,
  excerpt: posts.excerpt,
  lang: posts.lang,
  publishedAt: posts.publishedAt,
  updatedAt: posts.updatedAt,
};

/** What a card shows: the summary and its cover, if any. */
const postCard = { ...postSummary, coverPath: media.path, coverAlt: media.alt };

const categoryFields = {
  id: categories.id,
  parentId: categories.parentId,
  slug: categories.slug,
  name: categories.name,
  description: categories.description,
  sortOrder: categories.sortOrder,
};

interface Page {
  /** Omit for every row (SQLite treats a negative LIMIT as none). */
  limit?: number;
  offset?: number;
}

export function listPublishedPosts(db: Db, { limit = -1, offset = 0 }: Page = {}) {
  return db.select(postCard).from(posts).leftJoin(media, eq(posts.coverMediaId, media.id)).where(isPublished).orderBy(desc(posts.publishedAt), desc(posts.id)).limit(limit).offset(offset);
}

/** A published post with its notes (and cited sources), categories and cover image, or null. */
export async function getPublishedPost(db: Db, slug: string) {
  const [post] = await db.select().from(posts).where(and(isPublished, eq(posts.slug, slug))).limit(1);
  if (!post) return null;
  // Not db.batch: drizzle-orm 0.45.4's D1 batch mis-maps joined columns that share names (e.g. id, created_at).
  const [postNotes, postCats, cover] = await Promise.all([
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
    post.coverMediaId === null ? [] : db.select().from(media).where(eq(media.id, post.coverMediaId)),
  ]);
  return { post, notes: postNotes, categories: postCats, cover: cover[0] ?? null };
}

/** A published post's like count, or null if there is no such published post. */
export async function getPublishedLikeCount(db: Db, slug: string): Promise<number | null> {
  const [row] = await db.select({ count: posts.likeCount }).from(posts).where(and(isPublished, eq(posts.slug, slug)));
  return row?.count ?? null;
}

/** The whole taxonomy as flat rows; build trees and breadcrumbs with src/domain/category-tree. */
export function listCategories(db: Db) {
  return db.select(categoryFields).from(categories);
}

/** Published posts in a category and all of its descendants, newest first. */
export function listPublishedPostsInCategory(db: Db, categoryId: number, { limit = -1, offset = 0 }: Page = {}) {
  return db
    .selectDistinct(postCard)
    .from(posts)
    .leftJoin(media, eq(posts.coverMediaId, media.id))
    .innerJoin(postCategories, eq(postCategories.postId, posts.id))
    .where(and(isPublished, sql`${postCategories.categoryId} in (${categorySubtree(categoryId)})`))
    .orderBy(desc(posts.publishedAt), desc(posts.id))
    .limit(limit)
    .offset(offset);
}

/**
 * Connections of a published post in both directions, each labelled from this post's side
 * (outgoing: label, incoming: inverse label). Empty if this post is a draft; links to drafts are dropped.
 * Group them for display with src/domain/connections.
 */
export async function listPublishedConnections(db: Db, postId: number) {
  const here = alias(posts, 'here');
  const side = (hereId: AnySQLiteColumn, otherId: AnySQLiteColumn, label: 'label' | 'inverseLabel') =>
    db
      .select({ relationId: relations.id, label: relationTypes[label], note: relations.note, post: postSummary })
      .from(relations)
      .innerJoin(relationTypes, eq(relations.typeId, relationTypes.id))
      .innerJoin(here, and(eq(here.id, hereId), eq(here.status, 'published')))
      .innerJoin(posts, and(eq(posts.id, otherId), isPublished))
      .where(eq(hereId, postId));
  // Not db.batch (see getPublishedPost).
  const [outgoing, incoming] = await Promise.all([
    side(relations.fromPostId, relations.toPostId, 'label'),
    side(relations.toPostId, relations.fromPostId, 'inverseLabel'),
  ]);
  return [...outgoing, ...incoming];
}

/** Every published post and the connections between them, for the connection graph. */
export const listPublishedGraph = (db: Db) => graphRows(db, { publishedOnly: true });
