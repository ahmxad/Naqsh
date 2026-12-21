import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb } from '../../helpers/d1';
import type { Db } from '../../../src/db/client';
import { listPosts } from '../../../src/db/queries/admin/posts';

let db: Db;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ db, dispose } = await createMigratedDb({ seed: true }));
});
afterAll(() => dispose());

const titles = async (...args: Parameters<typeof listPosts>) => (await listPosts(...args)).map((p) => p.slug);

describe('listPosts (admin)', () => {
  it('includes drafts', async () => {
    expect(await titles(db)).toContain('canary-draft-do-not-publish');
  });

  it('filters by status', async () => {
    expect(await titles(db, { status: 'draft' })).toEqual(['canary-draft-do-not-publish']);
    expect(await titles(db, { status: 'published' })).not.toContain('canary-draft-do-not-publish');
  });

  it('filters by a category including its subcategories', async () => {
    // Category 2 (Islamic World) holds post 3 directly and posts 1, 2, 4 through descendants.
    expect((await titles(db, { categoryId: 2 })).sort()).toHaveLength(4);
    expect(await titles(db, { categoryId: 8 })).toEqual([]);
  });

  it('searches titles case-insensitively, treating % and _ literally', async () => {
    expect(await titles(db, { q: 'MONGOL' })).toEqual(['mongol-siege-of-baghdad-1258']);
    expect(await titles(db, { q: '%' })).toEqual([]);
  });
});
