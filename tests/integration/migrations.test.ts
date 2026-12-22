// Database migration & integrity tests (PLAN.md → Testing roadmap, Phase 3).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { applySqlFiles, createMigratedDb, createTestD1, type TestD1 } from '../helpers/d1';
import { migrationFiles } from '../../src/db/sql-files';
import { numberNotes } from '../../src/domain/citations';

let d1: TestD1;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ d1, dispose } = await createMigratedDb({ seed: true }));
});
afterAll(() => dispose());

const run = (sql: string, ...params: unknown[]) => d1.prepare(sql).bind(...params).run();

describe('migrations', () => {
  it('every journal entry has its SQL file and vice versa', () => {
    const journal = JSON.parse(readFileSync('migrations/meta/_journal.json', 'utf8')) as { entries: { tag: string }[] };
    const tags = journal.entries.map((e) => `migrations/${e.tag}.sql`);
    expect(migrationFiles()).toEqual(tags);
    for (const file of tags) expect(existsSync(file)).toBe(true);
  });

  it('creates the content tables', async () => {
    const { results } = await d1.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '\\_cf\\_%' escape '\\' order by name").all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(['categories', 'likes', 'login_attempts', 'media', 'notes', 'post_categories', 'posts', 'relation_types', 'relations', 'sessions', 'site_status', 'sources']);
  });

  it('declares the foreign keys the data model relies on', async () => {
    const fks = async (table: string) =>
      (await d1.prepare(`select "table" as target, "from" as col, on_delete from pragma_foreign_key_list('${table}') order by col`).all()).results;
    expect(await fks('notes')).toEqual([
      { target: 'posts', col: 'post_id', on_delete: 'CASCADE' },
      { target: 'sources', col: 'source_id', on_delete: 'RESTRICT' },
    ]);
    expect(await fks('post_categories')).toEqual([
      { target: 'categories', col: 'category_id', on_delete: 'RESTRICT' },
      { target: 'posts', col: 'post_id', on_delete: 'CASCADE' },
    ]);
    expect(await fks('posts')).toEqual([{ target: 'media', col: 'cover_media_id', on_delete: 'SET NULL' }]);
    expect(await fks('categories')).toEqual([{ target: 'categories', col: 'parent_id', on_delete: 'RESTRICT' }]);
    expect(await fks('relations')).toEqual([
      { target: 'posts', col: 'from_post_id', on_delete: 'CASCADE' },
      { target: 'posts', col: 'to_post_id', on_delete: 'CASCADE' },
      { target: 'relation_types', col: 'type_id', on_delete: 'RESTRICT' },
    ]);
  });
});

/** Apply the migrations before `name`, insert posts with a note and a relation, then apply the rest: nothing may cascade away. */
async function migrateOverRows(name: string, check: (d1: TestD1) => Promise<void>) {
  const files = migrationFiles();
  const at = files.findIndex((f) => f.includes(name));
  const { db: fresh, dispose: close } = await createTestD1();
  try {
    await applySqlFiles(fresh, files.slice(0, at));
    await fresh.batch([
      fresh.prepare("insert into posts (id, slug, title) values (1, 'a', 'A'), (2, 'b', 'B')"),
      fresh.prepare("insert into notes (post_id, key, text) values (1, 'k', 'note')"),
      fresh.prepare("insert into relations (from_post_id, to_post_id, type_id) values (1, 2, 1)"),
    ]);
    await applySqlFiles(fresh, files.slice(at));
    const count = async (table: string) => (await fresh.prepare(`select count(*) as n from ${table}`).first<{ n: number }>())!.n;
    expect([await count('posts'), await count('notes'), await count('relations')]).toEqual([2, 1, 1]);
    await check(fresh);
  } finally {
    await close();
  }
}

describe('migrations over existing rows', () => {
  it('0003_post_lang adds the language without dropping posts, notes or relations', () =>
    migrateOverRows('0003_post_lang', async (fresh) => {
      expect((await fresh.prepare('select lang from posts where id = 1').first<{ lang: string }>())!.lang).toBe('en');
    }));

  it('0004_presentation_media adds presentation defaults without dropping posts, notes or relations', () =>
    migrateOverRows('0004_presentation_media', async (fresh) => {
      expect(await fresh.prepare('select cover_media_id, cover_style, layout, accent, theme from posts where id = 1').first()).toEqual({
        cover_media_id: null,
        cover_style: 'banner',
        layout: 'standard',
        accent: 'lapis',
        theme: 'auto',
      });
    }));
});

describe('constraints', () => {
  it.each([
    ['a published post without a date', "insert into posts (slug, title, status) values ('x1', 'X', 'published')", /CHECK/],
    ['an unknown post language', "insert into posts (slug, title, lang) values ('x3', 'X', 'xx')", /CHECK/],
    ['an unknown post status', "insert into posts (slug, title, status) values ('x2', 'X', 'archived')", /CHECK/],
    ['a duplicate post slug', "insert into posts (slug, title) values ('house-of-wisdom-in-abbasid-baghdad', 'Dup')", /UNIQUE/],
    ['an unknown accent', "update posts set accent = 'neon' where id = 1", /CHECK/],
    ['an unknown layout', "update posts set layout = 'grid' where id = 1", /CHECK/],
    ['an unknown theme', "update posts set theme = 'sepia' where id = 1", /CHECK/],
    ['an unknown cover style', "update posts set cover_style = 'tiled' where id = 1", /CHECK/],
    ['a cover that is not in the media library', "update posts set cover_media_id = 999 where id = 1", /FOREIGN KEY/],
    ['an image without alt text', "insert into media (path, alt) values ('src/assets/media/x.jpg', '  ')", /CHECK/],
    ['an unknown source kind', "insert into sources (kind, title) values ('tertiary', 'X')", /CHECK/],
    ['a note with neither source nor text', "insert into notes (post_id, key) values (1, 'empty')", /CHECK/],
    ['a note key with spaces', "insert into notes (post_id, key, text) values (1, 'bad key', 'x')", /CHECK/],
    ['a note citing a missing source', "insert into notes (post_id, key, source_id) values (1, 'ghost', 999)", /FOREIGN KEY/],
    ['a duplicate top-level category slug', "insert into categories (slug, name) values ('history', 'Dup')", /UNIQUE/],
    ['a duplicate sibling category slug', "insert into categories (parent_id, slug, name) values (1, 'islamic-world', 'Dup')", /UNIQUE/],
    ['a category that is its own parent', "update categories set parent_id = id where id = 8", /CHECK/],
    ['a self-link', "insert into relations (from_post_id, to_post_id, type_id) values (1, 1, 1)", /CHECK/],
    ['a duplicate relation', "insert into relations (from_post_id, to_post_id, type_id) select from_post_id, to_post_id, type_id from relations limit 1", /UNIQUE/],
    ['a relation of an unknown kind', "insert into relations (from_post_id, to_post_id, type_id) values (1, 2, 999)", /FOREIGN KEY/],
    ['deleting a relation kind in use', "delete from relation_types where key = 'predecessor'", /FOREIGN KEY/],
    ['a duplicate relation kind key', "insert into relation_types (key, label, inverse_label) values ('predecessor', 'X', 'Y')", /UNIQUE/],
  ])('rejects %s', async (_label, sql, error) => {
    await expect(run(sql)).rejects.toThrow(error);
  });

  it('allows the same category slug under different parents', async () => {
    await run("insert into categories (parent_id, slug, name) values (7, 'islamic-world', 'Islamic World (geography)')");
  });

  it('deleting an image clears the cover but keeps the post', async () => {
    const { meta } = await run("insert into media (path, alt) values ('src/assets/media/tmp.jpg', 'A test image')");
    await run('update posts set cover_media_id = ? where id = 2', meta.last_row_id);
    await run('delete from media where id = ?', meta.last_row_id);
    expect(await d1.prepare('select cover_media_id from posts where id = 2').first()).toEqual({ cover_media_id: null });
  });

  it('fills created/updated timestamps by default', async () => {
    const row = await d1.prepare('select created_at, updated_at from sources where id = 1').first<{ created_at: number; updated_at: number }>();
    expect(row!.created_at).toBeGreaterThan(Date.UTC(2026, 0, 1));
    expect(row!.updated_at).toBe(row!.created_at);
  });
});

describe('seed data integrity', () => {
  it('every published post references only existing notes and uses all of them', async () => {
    const { results: posts } = await d1.prepare("select id, slug, body from posts where status = 'published'").all<{ id: number; slug: string; body: string }>();
    expect(posts.length).toBeGreaterThan(0);
    for (const post of posts) {
      const { results: notes } = await d1.prepare('select key from notes where post_id = ?').bind(post.id).all<{ key: string }>();
      const { missing, unused } = numberNotes(post.body, notes);
      expect({ slug: post.slug, missing, unused: unused.map((n) => n.key) }).toEqual({ slug: post.slug, missing: [], unused: [] });
    }
  });
});
