// Phase 4 acceptance: typed, stored-once, bidirectional connections.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb, type TestD1 } from '../helpers/d1';
import type { Db } from '../../src/db/client';
import { createPost, deletePost, publishPost } from '../../src/db/queries/admin/posts';
import { changeRelationType, connectPosts, createRelationType, disconnectPosts } from '../../src/db/queries/admin/connections';
import { listPublishedConnections } from '../../src/db/queries/public';
import { groupConnections } from '../../src/domain/connections';

let d1: TestD1;
let db: Db;
let dispose: () => Promise<void>;
const type: Record<string, number> = {};

beforeAll(async () => {
  ({ d1, db, dispose } = await createMigratedDb());
  const { results } = await d1.prepare('select id, key from relation_types').all<{ id: number; key: string }>();
  for (const r of results) type[r.key] = r.id;
});
afterAll(() => dispose());

let n = 0;
async function published(title: string) {
  const post = await createPost(db, { slug: `post-${++n}`, title });
  return publishPost(db, post.id);
}
const relationCount = async () => (await d1.prepare('select count(*) as n from relations').first<{ n: number }>())!.n;
const view = async (postId: number) =>
  (await listPublishedConnections(db, postId)).map((c) => [c.label, c.post.title, c.note]).sort();

describe('relation types', () => {
  it('ships the built-in kinds with the migrations', () => {
    expect(Object.keys(type).sort()).toEqual(['contrasting-account', 'predecessor', 'related-civilization', 'related-event', 'related-person']);
  });

  it('adds a new kind as a row, usable immediately (no migration)', async () => {
    const a = await published('Treaty');
    const b = await published('War');
    const kind = await createRelationType(db, { key: 'cause', label: 'Cause', inverseLabel: 'Effect', symmetric: false });
    await connectPosts(db, { fromPostId: a.id, toPostId: b.id, typeId: kind.id });
    expect(await view(b.id)).toEqual([['Effect', 'Treaty', null]]);
    await expect(createRelationType(db, { key: 'cause', label: 'x', inverseLabel: 'y', symmetric: false })).rejects.toMatchObject({ code: 'duplicate_relation' });
    await expect(createRelationType(db, { key: 'Not A Key', label: 'x', inverseLabel: 'y', symmetric: false })).rejects.toMatchObject({ code: 'invalid_slug' });
  });

  it('rejects a symmetric kind with two different labels', async () => {
    await expect(createRelationType(db, { key: 'odd', label: 'A', inverseLabel: 'B', symmetric: true })).rejects.toMatchObject({ code: 'invalid_relation_type' });
    await expect(d1.prepare("insert into relation_types (key, label, inverse_label, symmetric) values ('odd', 'A', 'B', 1)").run()).rejects.toThrow(/CHECK/);
  });
});

describe('connections', () => {
  it('A→B predecessor shows on A as predecessor and on B as consequence', async () => {
    const a = await published('Siege of Baghdad');
    const b = await published('House of Wisdom');
    await connectPosts(db, { fromPostId: a.id, toPostId: b.id, typeId: type.predecessor, note: 'why' });
    expect(await view(a.id)).toEqual([['Predecessor', 'House of Wisdom', 'why']]);
    expect(await view(b.id)).toEqual([['Consequence', 'Siege of Baghdad', 'why']]);
  });

  it('stores a symmetric pair once regardless of direction, and shows it on both sides', async () => {
    const a = await published('Al-Kindi');
    const b = await published('Al-Farabi');
    const before = await relationCount();
    const rel = await connectPosts(db, { fromPostId: b.id, toPostId: a.id, typeId: type['related-person'] });
    expect([rel.fromPostId, rel.toPostId]).toEqual([a.id, b.id]);
    await expect(connectPosts(db, { fromPostId: a.id, toPostId: b.id, typeId: type['related-person'] })).rejects.toMatchObject({ code: 'duplicate_relation' });
    expect(await relationCount()).toBe(before + 1);
    expect(await view(a.id)).toEqual([['Related person', 'Al-Farabi', null]]);
    expect(await view(b.id)).toEqual([['Related person', 'Al-Kindi', null]]);
  });

  it('rejects duplicates and self-links', async () => {
    const a = await published('A');
    const b = await published('B');
    await connectPosts(db, { fromPostId: a.id, toPostId: b.id, typeId: type.predecessor });
    await expect(connectPosts(db, { fromPostId: a.id, toPostId: b.id, typeId: type.predecessor })).rejects.toMatchObject({ code: 'duplicate_relation' });
    await expect(connectPosts(db, { fromPostId: a.id, toPostId: a.id, typeId: type['related-event'] })).rejects.toMatchObject({ code: 'self_relation' });
    await expect(d1.prepare('insert into relations (from_post_id, to_post_id, type_id) values (?, ?, ?)').bind(a.id, a.id, type.predecessor).run()).rejects.toThrow(/CHECK/);
  });

  it('rejects unknown posts and kinds', async () => {
    const a = await published('Lonely');
    await expect(connectPosts(db, { fromPostId: a.id, toPostId: 9999, typeId: type['related-event'] })).rejects.toMatchObject({ code: 'not_found' });
    await expect(connectPosts(db, { fromPostId: a.id, toPostId: a.id + 1, typeId: 9999 })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('changes the kind (re-normalizing for symmetric kinds) and disconnects', async () => {
    const a = await published('Earlier');
    const b = await published('Later');
    const rel = await connectPosts(db, { fromPostId: b.id, toPostId: a.id, typeId: type.predecessor });
    const changed = await changeRelationType(db, rel.id, type['contrasting-account']);
    expect([changed.fromPostId, changed.toPostId, changed.typeId]).toEqual([a.id, b.id, type['contrasting-account']]);
    expect(await view(b.id)).toEqual([['Contrasting account', 'Earlier', null]]);
    await expect(changeRelationType(db, 9999, type.predecessor)).rejects.toMatchObject({ code: 'not_found' });
    await disconnectPosts(db, rel.id);
    expect(await view(a.id)).toEqual([]);
  });

  it('rejects changing a kind into a duplicate', async () => {
    const a = await published('X');
    const b = await published('Y');
    await connectPosts(db, { fromPostId: a.id, toPostId: b.id, typeId: type['related-event'] });
    const rel = await connectPosts(db, { fromPostId: a.id, toPostId: b.id, typeId: type['related-person'] });
    await expect(changeRelationType(db, rel.id, type['related-event'])).rejects.toMatchObject({ code: 'duplicate_relation' });
  });

  it('deleting a post removes its connections in both directions', async () => {
    const a = await published('Doomed');
    const b = await published('Survivor 1');
    const c = await published('Survivor 2');
    await connectPosts(db, { fromPostId: a.id, toPostId: b.id, typeId: type.predecessor });
    await connectPosts(db, { fromPostId: c.id, toPostId: a.id, typeId: type.predecessor });
    const before = await relationCount();
    await deletePost(db, a.id);
    expect(await relationCount()).toBe(before - 2);
    expect(await view(b.id)).toEqual([]);
    expect(await view(c.id)).toEqual([]);
  });

  it('hides connections to and from drafts', async () => {
    const pub = await published('Public');
    const draft = await createPost(db, { slug: `draft-${++n}`, title: 'Draft' });
    await connectPosts(db, { fromPostId: pub.id, toPostId: draft.id, typeId: type.predecessor });
    await connectPosts(db, { fromPostId: draft.id, toPostId: pub.id, typeId: type['related-event'] });
    expect(await view(pub.id)).toEqual([]);
    expect(await view(draft.id)).toEqual([]);
    await publishPost(db, draft.id);
    expect(await view(pub.id)).toEqual([['Predecessor', 'Draft', null], ['Related event', 'Draft', null]]);
  });

  it('feeds the grouped view model', async () => {
    const hub = await published('Hub');
    const p1 = await published('Zeta');
    const p2 = await published('Alpha');
    await connectPosts(db, { fromPostId: hub.id, toPostId: p1.id, typeId: type['related-event'] });
    await connectPosts(db, { fromPostId: p2.id, toPostId: hub.id, typeId: type['related-event'] });
    await connectPosts(db, { fromPostId: p1.id, toPostId: hub.id, typeId: type.predecessor });
    const groups = groupConnections(await listPublishedConnections(db, hub.id));
    expect(groups.map((g) => [g.label, g.connections.map((c) => c.post.title)])).toEqual([
      ['Consequence', ['Zeta']],
      ['Related event', ['Alpha', 'Zeta']],
    ]);
  });
});
