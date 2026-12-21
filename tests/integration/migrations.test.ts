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
    expect(results.map((r) => r.name)).toEqual(['categories', 'notes', 'post_categories', 'posts', 'relation_types', 'relations', 'sources']);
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
    expect(await fks('categories')).toEqual([{ target: 'categories', col: 'parent_id', on_delete: 'RESTRICT' }]);
    expect(await fks('relations')).toEqual([
      { target: 'posts', col: 'from_post_id', on_delete: 'CASCADE' },
      { target: 'posts', col: 'to_post_id', on_delete: 'CASCADE' },
      { target: 'relation_types', col: 'type_id', on_delete: 'RESTRICT' },
    ]);
  });
});

describe('0003_post_lang', () => {
  it('adds the language without dropping posts or their cascading notes and relations', async () => {
    const files = migrationFiles();
    const at = files.findIndex((f) => f.includes('0003_post_lang'));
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
      expect((await fresh.prepare('select lang from posts where id = 1').first<{ lang: string }>())!.lang).toBe('en');
    } finally {
      await close();
    }
  });
});

describe('constraints', () => {
  it.each([
    ['a published post without a date', "insert into posts (slug, title, status) values ('x1', 'X', 'published')", /CHECK/],
    ['an unknown post language', "insert into posts (slug, title, lang) values ('x3', 'X', 'xx')", /CHECK/],
    ['an unknown post status', "insert into posts (slug, title, status) values ('x2', 'X', 'archived')", /CHECK/],
    ['a duplicate post slug', "insert into posts (slug, title) values ('house-of-wisdom-in-abbasid-baghdad', 'Dup')", /UNIQUE/],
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
