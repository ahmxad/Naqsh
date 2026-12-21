/**
 * Admin-only queries (sources and notes). Never import from public pages; callers must have checked the
 * admin session server-side (Phase 7). Input shapes are validated with Zod at the HTTP boundary (src/server/).
 */
import { and, asc, count, eq } from 'drizzle-orm';
import type { Db } from '../../client';
import { notes, sources } from '../../schema';
import type { NewNote, NewSource } from '../../types';
import { DomainError } from '../../../domain/errors';
import { NOTE_KEY_PATTERN } from '../../../domain/citations';
import { onConstraint, type ConstraintRule } from './shared';

export type SourceFields = Omit<NewSource, 'id' | 'createdAt' | 'updatedAt'>;
export type NoteFields = Pick<NewNote, 'key' | 'sourceId' | 'locator' | 'quote' | 'text'>;

/** The library with how many notes cite each source, sorted like a bibliography. */
export function listSources(db: Db) {
  return db
    .select({ source: sources, citations: count(notes.id) })
    .from(sources)
    .leftJoin(notes, eq(notes.sourceId, sources.id))
    .groupBy(sources.id)
    .orderBy(asc(sources.authors), asc(sources.title));
}

export async function createSource(db: Db, input: SourceFields) {
  const [source] = await db.insert(sources).values(input).returning();
  return source;
}

export async function updateSource(db: Db, id: number, input: SourceFields) {
  const [source] = await db.update(sources).set(input).where(eq(sources.id, id)).returning();
  if (!source) throw new DomainError('not_found', `Source ${id} does not exist.`);
  return source;
}

export function deleteSource(db: Db, id: number) {
  return onConstraint(() => db.delete(sources).where(eq(sources.id, id)), ['FOREIGN KEY', 'source_in_use', 'This source is still cited by at least one note.']);
}

function assertNote(input: NoteFields) {
  if (!NOTE_KEY_PATTERN.test(input.key)) throw new DomainError('invalid_note_key', `"${input.key}" is not a valid note key (letters, numbers, - and _).`);
  if (input.sourceId == null && !input.text) throw new DomainError('empty_note', 'A note needs a source, some text, or both.');
}

const noteRules = (key: string): ConstraintRule[] => [
  ['UNIQUE', 'duplicate_note_key', `This post already has a note with the key "${key}".`],
  ['FOREIGN KEY', 'not_found', 'The post or the cited source no longer exists.'],
];

export async function createNote(db: Db, input: NoteFields & { postId: number }) {
  assertNote(input);
  const [note] = await onConstraint(() => db.insert(notes).values(input).returning(), ...noteRules(input.key));
  return note;
}

/** Notes are addressed through their post, so a form can't edit another post's note by changing the id. */
export async function updateNote(db: Db, postId: number, id: number, input: NoteFields) {
  assertNote(input);
  const [note] = await onConstraint(
    () => db.update(notes).set(input).where(and(eq(notes.id, id), eq(notes.postId, postId))).returning(),
    ...noteRules(input.key),
  );
  if (!note) throw new DomainError('not_found', `Note ${id} does not exist on this post.`);
  return note;
}

export async function deleteNote(db: Db, postId: number, id: number) {
  await db.delete(notes).where(and(eq(notes.id, id), eq(notes.postId, postId)));
}
