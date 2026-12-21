/**
 * Admin-only queries (sources and notes). Never import from public pages; callers must have checked the
 * admin session server-side (Phase 7). Input shapes are validated with Zod at the HTTP boundary (src/server/).
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../client';
import { notes, sources } from '../../schema';
import type { NewNote, NewSource } from '../../types';
import { DomainError } from '../../../domain/errors';
import { NOTE_KEY_PATTERN } from '../../../domain/citations';
import { onConstraint } from './shared';

export async function createSource(db: Db, input: Omit<NewSource, 'id' | 'createdAt' | 'updatedAt'>) {
  const [source] = await db.insert(sources).values(input).returning();
  return source;
}

export function deleteSource(db: Db, id: number) {
  return onConstraint(() => db.delete(sources).where(eq(sources.id, id)), ['FOREIGN KEY', 'source_in_use', 'This source is still cited by at least one note.']);
}

export async function createNote(db: Db, input: Omit<NewNote, 'id' | 'createdAt' | 'updatedAt'>) {
  if (!NOTE_KEY_PATTERN.test(input.key)) throw new DomainError('invalid_note_key', `"${input.key}" is not a valid note key (letters, numbers, - and _).`);
  const [note] = await db.insert(notes).values(input).returning();
  return note;
}
