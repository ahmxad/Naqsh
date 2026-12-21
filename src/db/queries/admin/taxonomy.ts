/**
 * Admin-only queries (categories). Never import from public pages; callers must have checked the
 * admin session server-side (Phase 7). Input shapes are validated with Zod at the HTTP boundary (src/server/).
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../client';
import { categories } from '../../schema';
import type { NewCategory } from '../../types';
import { DomainError } from '../../../domain/errors';
import { wouldCreateCycle } from '../../../domain/category-tree';
import { assertSlug, onConstraint } from './shared';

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
