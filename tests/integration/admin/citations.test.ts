import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb } from '../../helpers/d1';
import type { Db } from '../../../src/db/client';
import { createNote, deleteNote, listSources, updateNote, updateSource } from '../../../src/db/queries/admin/citations';
import { getPost } from '../../../src/db/queries/admin/posts';

let db: Db;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ db, dispose } = await createMigratedDb({ seed: true }));
});
afterAll(() => dispose());

const note = { key: 'k', sourceId: null, locator: null, quote: null, text: 'Commentary.' };

describe('source library', () => {
  it('counts the notes citing each source', async () => {
    const counts = Object.fromEntries((await listSources(db)).map((s) => [s.source.id, s.citations]));
    expect(counts).toMatchObject({ 1: 1, 2: 1, 6: 1 });
  });

  it('updates a source and reports unknown ids', async () => {
    const [{ source }] = await listSources(db);
    const { id, createdAt, updatedAt, ...fields } = source;
    expect((await updateSource(db, id, { ...fields, publisher: 'New publisher' })).publisher).toBe('New publisher');
    await expect(updateSource(db, 999, fields)).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('notes', () => {
  it('rejects a duplicate key, an empty note and a missing source with domain errors', async () => {
    await expect(createNote(db, { ...note, postId: 1, key: 'fihrist' })).rejects.toMatchObject({ code: 'duplicate_note_key' });
    await expect(createNote(db, { ...note, postId: 1, text: null })).rejects.toMatchObject({ code: 'empty_note' });
    await expect(createNote(db, { ...note, postId: 1, sourceId: 999 })).rejects.toMatchObject({ code: 'not_found' });
  });

  it("only edits or deletes a note through its own post", async () => {
    const created = await createNote(db, { ...note, postId: 1 });
    await expect(updateNote(db, 2, created.id, { ...note, text: 'hijacked' })).rejects.toMatchObject({ code: 'not_found' });
    await deleteNote(db, 2, created.id);
    expect((await getPost(db, 1))!.notes.map((n) => n.note.text)).toContain('Commentary.');

    await updateNote(db, 1, created.id, { ...note, key: 'k2', sourceId: 2, locator: 'p. 3' });
    expect((await getPost(db, 1))!.notes.find((n) => n.note.id === created.id)).toMatchObject({ note: { key: 'k2', locator: 'p. 3' }, source: { id: 2 } });
    await deleteNote(db, 1, created.id);
    expect((await getPost(db, 1))!.notes.some((n) => n.note.id === created.id)).toBe(false);
  });
});
