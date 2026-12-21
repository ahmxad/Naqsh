import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb } from '../../helpers/d1';
import type { Db } from '../../../src/db/client';
import { createPost, getPost, listPosts, savePost, type PostFields } from '../../../src/db/queries/admin/posts';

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
    expect(await titles(db, { categoryId: 8 })).toEqual(['samarkand-on-the-silk-roads']);
    expect(await titles(db, { categoryId: 6 })).toEqual([]);
  });

  it('searches titles case-insensitively, treating % and _ literally', async () => {
    expect(await titles(db, { q: 'MONGOL' })).toEqual(['mongol-siege-of-baghdad-1258']);
    expect(await titles(db, { q: '%' })).toEqual([]);
  });
});

describe('createPost / savePost', () => {
  const fields = (patch: Partial<PostFields> = {}): PostFields => ({
    title: 'T', slug: 'save-test', subtitle: null, excerpt: null, body: '', lang: 'en', publishedAt: null,
    coverMediaId: null, coverStyle: 'banner', layout: 'standard', accent: 'lapis', theme: 'auto', ...patch,
  });

  it('rejects a slug another post uses, with a domain error', async () => {
    await expect(createPost(db, { title: 'Dup', slug: 'house-of-wisdom-in-abbasid-baghdad', subtitle: null, excerpt: null, body: '', lang: 'en' })).rejects.toMatchObject({ code: 'duplicate_slug' });
    const post = await createPost(db, { title: 'T', slug: 'save-test', subtitle: null, excerpt: null, body: '', lang: 'en' });
    await expect(savePost(db, post.id, fields({ slug: 'mongol-siege-of-baghdad-1258' }), [])).rejects.toMatchObject({ code: 'duplicate_slug' });
  });

  it('saves fields and replaces the categories in one go', async () => {
    const [{ id }] = await listPosts(db, { q: 'T' }).then((r) => r.filter((p) => p.slug === 'save-test'));
    await savePost(db, id, fields({ title: 'Saved', accent: 'tyrian', layout: 'centered' }), [3, 3, 8]);
    let found = await getPost(db, id);
    expect(found!.post).toMatchObject({ title: 'Saved', accent: 'tyrian', layout: 'centered' });
    expect(found!.categoryIds.sort()).toEqual([3, 8]);
    await savePost(db, id, fields(), [1]);
    found = await getPost(db, id);
    expect(found!.categoryIds).toEqual([1]);
  });

  it('refuses to clear the publication date of a published post', async () => {
    await expect(savePost(db, 1, fields({ slug: 'house-of-wisdom-in-abbasid-baghdad' }), [])).rejects.toMatchObject({ code: 'missing_publication_date' });
  });

  it('reports a missing category or cover image instead of crashing, and changes nothing', async () => {
    const before = await getPost(db, 2);
    await expect(savePost(db, 2, fields({ slug: 'mongol-siege-of-baghdad-1258', publishedAt: new Date(), coverMediaId: 999 }), [3])).rejects.toMatchObject({ code: 'not_found' });
    await expect(savePost(db, 2, fields({ slug: 'mongol-siege-of-baghdad-1258', publishedAt: new Date() }), [999])).rejects.toMatchObject({ code: 'not_found' });
    expect(await getPost(db, 2)).toEqual(before);
  });

  it('getPost returns drafts and null for unknown ids', async () => {
    expect((await getPost(db, 4))!.post.status).toBe('draft');
    expect(await getPost(db, 999)).toBeNull();
  });
});
