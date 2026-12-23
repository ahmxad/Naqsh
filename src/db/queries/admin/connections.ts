/**
 * Admin-only queries (connections). Never import from public pages; callers must have checked the
 * admin session server-side. Input shapes are validated with Zod at the HTTP boundary (src/server/).
 */
import { asc, eq } from 'drizzle-orm';
import type { AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
import type { Db } from '../../client';
import { posts, relations, relationTypes } from '../../schema';
import type { NewRelationType } from '../../types';
import { DomainError } from '../../../domain/errors';
import { normalizePair } from '../../../domain/connections';
import { graphRows } from '../graph';
import { assertSlug, onConstraint, type ConstraintRule } from './shared';

/** A new connection kind is a row, not a migration. Symmetric kinds must use the same label both ways. */
export async function createRelationType(db: Db, input: Pick<NewRelationType, 'key' | 'label' | 'inverseLabel' | 'symmetric'>) {
  assertSlug(input.key);
  if (input.symmetric && input.label !== input.inverseLabel) {
    throw new DomainError('invalid_relation_type', 'A symmetric connection kind reads the same both ways, so both labels must match.');
  }
  const [type] = await onConstraint(() => db.insert(relationTypes).values(input).returning(), [
    'UNIQUE',
    'duplicate_relation',
    `A connection kind "${input.key}" already exists.`,
  ]);
  return type;
}

async function getRelationType(db: Db, id: number) {
  const [type] = await db.select().from(relationTypes).where(eq(relationTypes.id, id));
  if (!type) throw new DomainError('not_found', `Connection kind ${id} does not exist.`);
  return type;
}

const duplicate: ConstraintRule = ['UNIQUE', 'duplicate_relation', 'These posts already have this connection.'];

/** Connect two posts: "`toPostId` is `fromPostId`'s <type label>". Symmetric kinds are stored once either way round. */
export async function connectPosts(db: Db, input: { fromPostId: number; toPostId: number; typeId: number; note?: string | null }) {
  const type = await getRelationType(db, input.typeId);
  const pair = normalizePair(input.fromPostId, input.toPostId, type.symmetric);
  const [relation] = await onConstraint(
    () => db.insert(relations).values({ ...pair, typeId: type.id, note: input.note ?? null }).returning(),
    duplicate,
    ['FOREIGN KEY', 'not_found', 'One of the posts does not exist.'],
  );
  return relation;
}

/** Change a connection's kind, keeping its direction (re-normalized if the new kind is symmetric). */
export async function changeRelationType(db: Db, id: number, typeId: number) {
  const [current] = await db.select().from(relations).where(eq(relations.id, id));
  if (!current) throw new DomainError('not_found', `Connection ${id} does not exist.`);
  const type = await getRelationType(db, typeId);
  const pair = normalizePair(current.fromPostId, current.toPostId, type.symmetric);
  const [relation] = await onConstraint(
    () => db.update(relations).set({ ...pair, typeId: type.id }).where(eq(relations.id, id)).returning(),
    duplicate,
  );
  return relation;
}

export async function disconnectPosts(db: Db, id: number) {
  await db.delete(relations).where(eq(relations.id, id));
}

/** Every connection kind, for pickers. */
export function listRelationTypes(db: Db) {
  return db.select().from(relationTypes).orderBy(asc(relationTypes.label));
}

/**
 * A post's connections in both directions, to posts of any status, each labelled from this post's side
 * (outgoing: label, incoming: inverse label). `direction` tells the editor which way the row is stored.
 */
export async function listConnections(db: Db, postId: number) {
  const other = { id: posts.id, slug: posts.slug, title: posts.title, excerpt: posts.excerpt, lang: posts.lang, status: posts.status };
  const side = (hereId: AnySQLiteColumn, otherId: AnySQLiteColumn, label: 'label' | 'inverseLabel') =>
    db
      .select({ relationId: relations.id, typeId: relations.typeId, label: relationTypes[label], note: relations.note, post: other })
      .from(relations)
      .innerJoin(relationTypes, eq(relations.typeId, relationTypes.id))
      .innerJoin(posts, eq(posts.id, otherId))
      .where(eq(hereId, postId));
  // Not db.batch for joined reads (CLAUDE.md → Database rules).
  const [outgoing, incoming] = await Promise.all([
    side(relations.fromPostId, relations.toPostId, 'label'),
    side(relations.toPostId, relations.fromPostId, 'inverseLabel'),
  ]);
  return [...outgoing.map((c) => ({ ...c, direction: 'outgoing' as const })), ...incoming.map((c) => ({ ...c, direction: 'incoming' as const }))];
}

/** The whole connection graph, drafts included. */
export const listGraph = (db: Db) => graphRows(db, { publishedOnly: false });
