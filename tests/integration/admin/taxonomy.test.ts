import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb } from '../../helpers/d1';
import type { Db } from '../../../src/db/client';
import { listCategories } from '../../../src/db/queries/public';
import { createCategory, reorderCategory, updateCategory } from '../../../src/db/queries/admin/taxonomy';
import { buildTree } from '../../../src/domain/category-tree';

let db: Db;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ db, dispose } = await createMigratedDb({ seed: true }));
});
afterAll(() => dispose());

const childNames = async (parentId: number | null) => {
  const rows = await listCategories(db);
  return buildTree(rows.filter((r) => r.parentId === parentId).map((r) => ({ ...r, parentId: null }))).map((r) => r.name);
};

describe('updateCategory', () => {
  it('renames and moves in one step', async () => {
    await updateCategory(db, 8, { name: 'Silk Road routes', slug: 'silk-road-routes', description: null, parentId: 1 });
    expect((await listCategories(db)).find((c) => c.id === 8)).toMatchObject({ name: 'Silk Road routes', slug: 'silk-road-routes', parentId: 1 });
  });

  it('refuses cycles, sibling slug clashes and missing parents with domain errors', async () => {
    await expect(updateCategory(db, 2, { name: 'Islamic World', slug: 'islamic-world', description: null, parentId: 5 })).rejects.toMatchObject({ code: 'category_cycle' });
    await expect(updateCategory(db, 8, { name: 'X', slug: 'islamic-world', description: null, parentId: 1 })).rejects.toMatchObject({ code: 'duplicate_category_slug' });
    await expect(createCategory(db, { name: 'X', slug: 'history', description: null, parentId: null, sortOrder: 0 })).rejects.toMatchObject({ code: 'duplicate_category_slug' });
    await expect(updateCategory(db, 8, { name: 'X', slug: 'x', description: null, parentId: 999 })).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('reorderCategory', () => {
  it('swaps a category with its neighbour in display order and stops at the ends', async () => {
    const before = await childNames(1);
    expect(before.length).toBeGreaterThanOrEqual(3);
    const second = (await listCategories(db)).find((c) => c.name === before[1])!;
    await reorderCategory(db, second.id, 'up');
    expect(await childNames(1)).toEqual([before[1], before[0], ...before.slice(2)]);
    await reorderCategory(db, second.id, 'up'); // already first: no change
    expect(await childNames(1)).toEqual([before[1], before[0], ...before.slice(2)]);
    await reorderCategory(db, second.id, 'down');
    expect(await childNames(1)).toEqual(before);
  });
});
