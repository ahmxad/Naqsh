/**
 * Historical connections: typed links between posts, stored once. A relation (from → to) reads
 * "to is from's <label>"; seen from `to`, the same row reads with the type's inverse label.
 */
import { DomainError } from './errors';

/**
 * The (from, to) pair to store. Symmetric kinds are order-free, so they are kept as (lower id, higher id)
 * and A–B can only exist once whichever way round it was entered.
 */
export function normalizePair(fromPostId: number, toPostId: number, symmetric: boolean): { fromPostId: number; toPostId: number } {
  if (fromPostId === toPostId) throw new DomainError('self_relation', 'A post cannot be connected to itself.');
  return symmetric && fromPostId > toPostId ? { fromPostId: toPostId, toPostId: fromPostId } : { fromPostId, toPostId };
}

/** One connection as seen from the current post: `label` is already the right side's label. */
export interface Connection<P extends { title: string }> {
  relationId: number;
  label: string;
  note: string | null;
  post: P;
}

export interface ConnectionGroup<P extends { title: string }> {
  label: string;
  connections: Connection<P>[];
}

/** Group a post's connections by label (alphabetical), posts by title inside each group. */
export function groupConnections<P extends { title: string }>(connections: readonly Connection<P>[]): ConnectionGroup<P>[] {
  const groups = new Map<string, Connection<P>[]>();
  for (const c of connections) groups.set(c.label, [...(groups.get(c.label) ?? []), c]);
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, list]) => ({ label, connections: list.sort((a, b) => a.post.title.localeCompare(b.post.title)) }));
}
