/**
 * Admin-only mutations. Never import from public pages; callers must have checked the admin
 * session server-side (Phase 7). Input shape validation (Zod) is added at the HTTP boundary in Phase 6.
 */
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../client';
import { categories, notes, postCategories, posts, relations, relationTypes, sources } from '../schema';
import type { NewCategory, NewNote, NewPost, NewRelationType, NewSource } from '../types';
import { DomainError, type DomainErrorCode } from '../../domain/errors';
import { isValidSlug } from '../../domain/slug';
import { wouldCreateCycle } from '../../domain/category-tree';
import { NOTE_KEY_PATTERN } from '../../domain/citations';
import { normalizePair } from '../../domain/connections';

function assertSlug(slug: string) {
  if (!isValidSlug(slug)) throw new DomainError('invalid_slug', `"${slug}" is not a valid slug (lowercase letters, numbers and single hyphens).`);
}

type ConstraintRule = [constraint: 'FOREIGN KEY' | 'UNIQUE', code: DomainErrorCode, message: string];

/** Turn constraint violations into domain errors the admin UI can explain. */
async function onConstraint<T>(run: () => Promise<T>, ...rules: ConstraintRule[]): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const text = String((error as Error)?.cause ?? error);
    const rule = rules.find(([constraint]) => text.includes(`${constraint} constraint failed`));
    if (rule) throw new DomainError(rule[1], rule[2]);
    throw error;
  }
}

// ── Posts ─────────────────────────────────────────────────────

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

// ── Categories ────────────────────────────────────────────────

export async function createCategory(db: Db, input: Pick<NewCategory, 'parentId' | 'slug' | 'name' | 'description' | 'sortOrder'>) {
  assertSlug(input.slug);
  const [category] = await db.insert(categories).values(input).returning();
  return category;
}

/** Move a category (and its whole subtree) under a new parent, or to the top level with null. */
export async function moveCategory(db: Db, id: number, newParentId: number | null) {
  const rows = await db.select({ id: categories.id, parentId: categories.parentId, name: categories.name, sortOrder: categories.sortOrder }).from(categories);
  if (!rows.some((r) => r.id === id)) throw new DomainError('not_found', `Category ${id} does not exist.`);
  if (wouldCreateCycle(rows, id, newParentId)) {
    throw new DomainError('category_cycle', 'A category cannot be moved under itself or one of its own subcategories.');
  }
  const [category] = await db.update(categories).set({ parentId: newParentId }).where(eq(categories.id, id)).returning();
  return category;
}

export function deleteCategory(db: Db, id: number) {
  return onConstraint(() => db.delete(categories).where(eq(categories.id, id)), [
    'FOREIGN KEY',
    'category_in_use',
    'This category still has subcategories or posts. Move or remove them first.',
  ]);
}

// ── Sources & notes ───────────────────────────────────────────

export async function createSource(db: Db, input: Omit<NewSource, 'id' | 'createdAt' | 'updatedAt'>) {
  const [source] = await db.insert(sources).values(input).returning();
  return source;
}

export function deleteSource(db: Db, id: number) {
  return onConstraint(() => db.delete(sources).where(eq(sources.id, id)), ['FOREIGN KEY', 'source_in_use', 'This source is still cited by at least one note.']);
}

export async function createNote(db: Db, input: Omit<NewNote, 'id' | 'createdAt' | 'updatedAt'>) {
  if (!NOTE_KEY_PATTERN.test(input.key)) throw new DomainError('invalid_note_key', `"${input.key}" is not a valid note key (letters, numbers, - and _).`);
  const [note] = await db.insert(notes).values(input).returning();
  return note;
}

// ── Connections ───────────────────────────────────────────────

/** A new connection kind is a row, not a migration. Symmetric kinds must use the same label both ways. */
export async function createRelationType(db: Db, input: Pick<NewRelationType, 'key' | 'label' | 'inverseLabel' | 'symmetric'>) {
  assertSlug(input.key);
  if (input.symmetric && input.label !== input.inverseLabel) {
    throw new DomainError('invalid_relation_type', 'A symmetric connection kind reads the same both ways, so both labels must match.');
  }
  const [type] = await onConstraint(() => db.insert(relationTypes).values(input).returning(), [
    'UNIQUE',
    'duplicate_relation',
    `A connection kind "${input.key}" already exists.`,
  ]);
  return type;
}

async function getRelationType(db: Db, id: number) {
  const [type] = await db.select().from(relationTypes).where(eq(relationTypes.id, id));
  if (!type) throw new DomainError('not_found', `Connection kind ${id} does not exist.`);
  return type;
}

const duplicate: ConstraintRule = ['UNIQUE', 'duplicate_relation', 'These posts already have this connection.'];

/** Connect two posts: "`toPostId` is `fromPostId`'s <type label>". Symmetric kinds are stored once either way round. */
export async function connectPosts(db: Db, input: { fromPostId: number; toPostId: number; typeId: number; note?: string | null }) {
  const type = await getRelationType(db, input.typeId);
  const pair = normalizePair(input.fromPostId, input.toPostId, type.symmetric);
  const [relation] = await onConstraint(
    () => db.insert(relations).values({ ...pair, typeId: type.id, note: input.note ?? null }).returning(),
    duplicate,
    ['FOREIGN KEY', 'not_found', 'One of the posts does not exist.'],
  );
  return relation;
}

/** Change a connection's kind, keeping its direction (re-normalized if the new kind is symmetric). */
export async function changeRelationType(db: Db, id: number, typeId: number) {
  const [current] = await db.select().from(relations).where(eq(relations.id, id));
  if (!current) throw new DomainError('not_found', `Connection ${id} does not exist.`);
  const type = await getRelationType(db, typeId);
  const pair = normalizePair(current.fromPostId, current.toPostId, type.symmetric);
  const [relation] = await onConstraint(
    () => db.update(relations).set({ ...pair, typeId: type.id }).where(eq(relations.id, id)).returning(),
    duplicate,
  );
  return relation;
}

export async function disconnectPosts(db: Db, id: number) {
  await db.delete(relations).where(eq(relations.id, id));
}
