/**
 * Admin-only queries (categories). Never import from public pages; callers must have checked the
 * admin session server-side (Phase 7). Input shapes are validated with Zod at the HTTP boundary (src/server/).
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../client';
import { categories } from '../../schema';
import type { NewCategory } from '../../types';
import { DomainError } from '../../../domain/errors';
import { buildTree, wouldCreateCycle } from '../../../domain/category-tree';
import { assertSlug, onConstraint, type ConstraintRule } from './shared';

const categoryRules = (slug: string): ConstraintRule[] => [
  ['UNIQUE', 'duplicate_category_slug', `Another category under the same parent already uses the slug "${slug}".`],
  ['FOREIGN KEY', 'not_found', 'The chosen parent category no longer exists.'],
];

const treeRows = (db: Db) =>
  db.select({ id: categories.id, parentId: categories.parentId, name: categories.name, sortOrder: categories.sortOrder }).from(categories);

async function assertCanMove(db: Db, id: number, newParentId: number | null) {
  const rows = await treeRows(db);
  if (!rows.some((r) => r.id === id)) throw new DomainError('not_found', `Category ${id} does not exist.`);
  if (wouldCreateCycle(rows, id, newParentId)) {
    throw new DomainError('category_cycle', 'A category cannot be moved under itself or one of its own subcategories.');
  }
}

export async function createCategory(db: Db, input: Pick<NewCategory, 'parentId' | 'slug' | 'name' | 'description' | 'sortOrder'>) {
  assertSlug(input.slug);
  const [category] = await onConstraint(() => db.insert(categories).values(input).returning(), ...categoryRules(input.slug));
  return category;
}

/** Move a category (and its whole subtree) under a new parent, or to the top level with null. */
export async function moveCategory(db: Db, id: number, newParentId: number | null) {
  await assertCanMove(db, id, newParentId);
  const [category] = await db.update(categories).set({ parentId: newParentId }).where(eq(categories.id, id)).returning();
  return category;
}

/** Rename and/or move a category in one step. */
export async function updateCategory(db: Db, id: number, input: Pick<NewCategory, 'parentId' | 'slug' | 'name' | 'description'>) {
  assertSlug(input.slug);
  await assertCanMove(db, id, input.parentId ?? null);
  const [category] = await onConstraint(() => db.update(categories).set(input).where(eq(categories.id, id)).returning(), ...categoryRules(input.slug));
  return category;
}

/** Move a category one place up or down among its siblings (display order), renumbering the siblings 0…n. */
export async function reorderCategory(db: Db, id: number, direction: 'up' | 'down') {
  const rows = await treeRows(db);
  const self = rows.find((r) => r.id === id);
  if (!self) throw new DomainError('not_found', `Category ${id} does not exist.`);
  // buildTree sorts exactly as readers see it; the siblings are the roots of a tree built from them alone.
  const siblings = buildTree(rows.filter((r) => r.parentId === self.parentId).map((r) => ({ ...r, parentId: null })));
  const from = siblings.findIndex((r) => r.id === id);
  const to = direction === 'up' ? from - 1 : from + 1;
  if (to < 0 || to >= siblings.length) return;
  [siblings[from], siblings[to]] = [siblings[to], siblings[from]];
  const [first, ...rest] = siblings.map((r, sortOrder) => db.update(categories).set({ sortOrder }).where(eq(categories.id, r.id)));
  await db.batch([first, ...rest]);
}

export function deleteCategory(db: Db, id: number) {
  return onConstraint(() => db.delete(categories).where(eq(categories.id, id)), [
    'FOREIGN KEY',
    'category_in_use',
    'This category still has subcategories or posts. Move or remove them first.',
  ]);
}
