import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb, type TestD1 } from '../helpers/d1';
import type { Db } from '../../src/db/client';
import { createPost, deletePost, publishPost, unpublishPost } from '../../src/db/queries/admin/posts';
import { createNote, createSource, deleteSource } from '../../src/db/queries/admin/citations';
import { getPublishedPost, listPublishedPosts } from '../../src/db/queries/public';
import { bibliography, numberNotes } from '../../src/domain/citations';

let d1: TestD1;
let db: Db;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ d1, db, dispose } = await createMigratedDb({ seed: true }));
});
afterAll(() => dispose());

describe('posts', () => {
  it('rejects invalid slugs before touching the database', async () => {
    await expect(createPost(db, { slug: 'Not A Slug', title: 'x' })).rejects.toMatchObject({ code: 'invalid_slug' });
  });

  it('creates drafts that only appear once published, keeping the first publication date', async () => {
    const post = await createPost(db, { slug: 'battle-of-talas-751', title: 'Battle of Talas, 751' });
    expect(post.status).toBe('draft');
    expect(await getPublishedPost(db, post.slug)).toBeNull();

    const first = await publishPost(db, post.id, new Date('2026-12-01T00:00:00Z'));
    expect(first.publishedAt?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect((await listPublishedPosts(db)).some((p) => p.slug === post.slug)).toBe(true);

    await unpublishPost(db, post.id);
    expect(await getPublishedPost(db, post.slug)).toBeNull();
    const again = await publishPost(db, post.id, new Date('2026-12-20T00:00:00Z'));
    expect(again.publishedAt?.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });

  it('lists every published post by default, and pages when asked', async () => {
    const all = await listPublishedPosts(db);
    expect(all.length).toBeGreaterThan(2);
    expect(await listPublishedPosts(db, { limit: 1, offset: 1 })).toEqual([all[1]]);
  });

  it('lists published posts newest first', async () => {
    const dates = (await listPublishedPosts(db)).map((p) => p.publishedAt!.getTime());
    expect(dates).toEqual([...dates].sort((a, b) => b - a));
  });

  it('finds posts by Arabic slug', async () => {
    const found = await getPublishedPost(db, 'ابن-خلدون-والمقدمة');
    expect(found?.post.title).toBe('ابن خلدون والمقدمة');
  });
});

describe('citations', () => {
  it('returns notes with their sources, ready for numbering and a split bibliography', async () => {
    const found = await getPublishedPost(db, 'house-of-wisdom-in-abbasid-baghdad');
    expect(found).not.toBeNull();
    const { numbered, missing, unused } = numberNotes(found!.post.body, found!.notes.map((n) => ({ ...n.note, source: n.source })));
    expect(missing).toEqual([]);
    expect(unused).toEqual([]);
    expect(numbered.map((n) => [n.number, n.key, n.source?.kind])).toEqual([
      [1, 'fihrist', 'primary'],
      [2, 'gutas', 'secondary'],
    ]);
    const bib = bibliography(found!.notes.map((n) => n.source));
    expect(bib.primary.map((s) => s.authors)).toEqual(['Ibn al-Nadīm']);
    expect(bib.secondary.map((s) => s.authors)).toEqual(['Gutas, Dimitri']);
    expect(found!.categories.map((c) => c.slug).sort()).toEqual(['house-of-wisdom', 'translation-movement']);
  });

  it('validates note keys', async () => {
    await expect(createNote(db, { postId: 1, key: 'has space', text: 'x' })).rejects.toMatchObject({ code: 'invalid_note_key' });
  });

  it('keeps cited sources from being deleted, and allows deleting uncited ones', async () => {
    await expect(deleteSource(db, 1)).rejects.toMatchObject({ code: 'source_in_use' });
    const orphan = await createSource(db, { kind: 'secondary', title: 'Unused reference' });
    await deleteSource(db, orphan.id);
  });

  it('deleting a post removes its notes and category links but keeps the sources', async () => {
    const post = await createPost(db, { slug: 'temporary', title: 'Temporary' });
    await createNote(db, { postId: post.id, key: 'k', sourceId: 2 });
    await d1.prepare('insert into post_categories (post_id, category_id) values (?, 1)').bind(post.id).run();
    await deletePost(db, post.id);
    const count = async (sql: string) => (await d1.prepare(sql).bind(post.id).first<{ n: number }>())!.n;
    expect(await count('select count(*) as n from notes where post_id = ?')).toBe(0);
    expect(await count('select count(*) as n from post_categories where post_id = ?')).toBe(0);
    expect((await d1.prepare('select count(*) as n from sources where id = 2').first<{ n: number }>())!.n).toBe(1);
  });
});
