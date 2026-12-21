import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb } from '../helpers/d1';
import type { Db } from '../../src/db/client';
import { createPost, publishPost, setPostCategories } from '../../src/db/queries/admin/posts';
import { createCategory, deleteCategory, moveCategory } from '../../src/db/queries/admin/taxonomy';
import { listCategories, listPublishedPostsInCategory } from '../../src/db/queries/public';
import { breadcrumb, buildTree } from '../../src/domain/category-tree';

let db: Db;
let dispose: () => Promise<void>;
const ids: number[] = [];

beforeAll(async () => {
  ({ db, dispose } = await createMigratedDb());
  // Eight levels deep: depth is data, not schema.
  let parentId: number | null = null;
  for (let level = 1; level <= 8; level++) {
    const c = await createCategory(db, { parentId, slug: `level-${level}`, name: `Level ${level}` });
    ids.push(c.id);
    parentId = c.id;
  }
});
afterAll(() => dispose());

describe('nested taxonomy', () => {
  it('supports arbitrary depth with breadcrumbs and a tree', async () => {
    const rows = await listCategories(db);
    expect(breadcrumb(rows, ids[7]).map((c) => c.slug)).toEqual(ids.map((_, i) => `level-${i + 1}`));
    let depth = 0;
    for (let node = buildTree(rows)[0]; node; node = node.children[0]) depth++;
    expect(depth).toBe(8);
  });

  it('refuses to move a category under its own descendant', async () => {
    await expect(moveCategory(db, ids[2], ids[6])).rejects.toMatchObject({ code: 'category_cycle' });
    await expect(moveCategory(db, ids[2], ids[2])).rejects.toMatchObject({ code: 'category_cycle' });
  });

  it('moves a whole subtree, including to the top level', async () => {
    await moveCategory(db, ids[5], null);
    const rows = await listCategories(db);
    expect(breadcrumb(rows, ids[7]).map((c) => c.slug)).toEqual(['level-6', 'level-7', 'level-8']);
    await moveCategory(db, ids[5], ids[4]);
  });

  it('will not delete a category that has subcategories or posts', async () => {
    await expect(deleteCategory(db, ids[0])).rejects.toMatchObject({ code: 'category_in_use' });
    const post = await createPost(db, { slug: 'leaf-post', title: 'Leaf post' });
    await setPostCategories(db, post.id, [ids[7]]);
    await expect(deleteCategory(db, ids[7])).rejects.toMatchObject({ code: 'category_in_use' });
  });

  it('deletes an empty leaf category', async () => {
    const leaf = await createCategory(db, { parentId: ids[7], slug: 'empty-leaf', name: 'Empty leaf' });
    await deleteCategory(db, leaf.id);
    expect((await listCategories(db)).some((c) => c.id === leaf.id)).toBe(false);
  });

  it('lists published posts from a category and all its descendants, never drafts', async () => {
    const draft = await createPost(db, { slug: 'deep-draft', title: 'Deep draft' });
    await setPostCategories(db, draft.id, [ids[6]]);
    const published = await createPost(db, { slug: 'deep-published', title: 'Deep published' });
    await setPostCategories(db, published.id, [ids[6], ids[1]]);
    await publishPost(db, published.id);

    const fromRoot = await listPublishedPostsInCategory(db, ids[0]);
    expect(fromRoot.map((p) => p.slug)).toEqual(['deep-published']); // listed once despite two categories
    expect(await listPublishedPostsInCategory(db, ids[7])).toEqual([]); // leaf-post is still a draft
  });
});
