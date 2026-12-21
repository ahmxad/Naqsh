// Guards the D1/SQLite behaviour our data model depends on (PLAN.md → ADR-001, data model sketch).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestD1, type TestD1 } from '../helpers/d1';

let db: TestD1;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await createTestD1());
  await db.batch([
    db.prepare('create table categories (id integer primary key, parent_id integer references categories(id) on delete restrict, name text not null)'),
    db.prepare('create table posts (id integer primary key, title text not null)'),
    db.prepare(`create table relations (
      id integer primary key,
      from_post_id integer not null references posts(id) on delete cascade,
      to_post_id integer not null references posts(id) on delete cascade,
      type text not null,
      unique (from_post_id, to_post_id, type),
      check (from_post_id <> to_post_id))`),
  ]);
});

afterAll(() => dispose());

describe('D1 capabilities Naqsh relies on', () => {
  it('builds a breadcrumb for an arbitrarily deep category with a recursive CTE', async () => {
    const names = ['History', 'Islamic World', 'Abbasid Caliphate', 'House of Wisdom', 'Translators'];
    for (const [i, name] of names.entries()) {
      await db.prepare('insert into categories (id, parent_id, name) values (?, ?, ?)').bind(i + 1, i === 0 ? null : i, name).run();
    }
    const { results } = await db
      .prepare(`with recursive trail(id, parent_id, name, depth) as (
          select id, parent_id, name, 0 from categories where id = ?
          union all
          select c.id, c.parent_id, c.name, t.depth + 1 from categories c join trail t on c.id = t.parent_id)
        select name from trail order by depth desc`)
      .bind(5)
      .all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(names);
  });

  it('enforces foreign keys (no orphan categories)', async () => {
    await expect(db.prepare('insert into categories (parent_id, name) values (999, ?)').bind('Orphan').run()).rejects.toThrow(/FOREIGN KEY/i);
    await expect(db.prepare('delete from categories where id = 1').run()).rejects.toThrow(/FOREIGN KEY/i);
  });

  it('stores a relationship once and rejects duplicates and self-links', async () => {
    await db.batch([db.prepare("insert into posts (id, title) values (1, 'Siege of Baghdad'), (2, 'Fall of the Abbasids')")]);
    await db.prepare("insert into relations (from_post_id, to_post_id, type) values (1, 2, 'consequence')").run();
    await expect(db.prepare("insert into relations (from_post_id, to_post_id, type) values (1, 2, 'consequence')").run()).rejects.toThrow(/UNIQUE/i);
    await expect(db.prepare("insert into relations (from_post_id, to_post_id, type) values (1, 1, 'related-event')").run()).rejects.toThrow(/CHECK/i);
  });

  it('derives backlinks from the single stored row', async () => {
    const { results } = await db.prepare('select from_post_id, type from relations where to_post_id = ?').bind(2).all();
    expect(results).toEqual([{ from_post_id: 1, type: 'consequence' }]);
  });

  it('cascades relationship deletion with the post', async () => {
    await db.prepare('delete from posts where id = 1').run();
    const row = await db.prepare('select count(*) as n from relations').first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it('rolls back a whole batch when one statement fails', async () => {
    await expect(
      db.batch([
        db.prepare("insert into posts (id, title) values (10, 'Draft A')"),
        db.prepare('insert into posts (id, title) values (10, ?)').bind('Duplicate id'),
      ]),
    ).rejects.toThrow();
    const row = await db.prepare('select count(*) as n from posts where id = 10').first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it('round-trips Arabic/RTL, combining marks and emoji text unchanged', async () => {
    const samples = ['نقش', 'بيت الحكمة', 'Ibn Khaldūn — ابن خلدون', 'Ṣalāḥ al-Dīn', '𓂀 hieroglyph', 'e\u0301 (combining)'];
    for (const [i, title] of samples.entries()) {
      await db.prepare('insert into posts (id, title) values (?, ?)').bind(100 + i, title).run();
    }
    const { results } = await db.prepare('select title from posts where id >= 100 order by id').all<{ title: string }>();
    expect(results.map((r) => r.title)).toEqual(samples);
  });
});
