// Drafts must never leave the database through public queries (CLAUDE.md §8).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb } from '../helpers/d1';
import type { Db } from '../../src/db/client';
import * as publicQueries from '../../src/db/queries/public';

// The seed contains a draft whose every field and note says CANARY-DRAFT, filed under category 5.
const CANARY = /CANARY/i;

let db: Db;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ db, dispose } = await createMigratedDb({ seed: true }));
});
afterAll(() => dispose());

// One probe per public query. Adding a query without a probe fails the coverage test below.
const probes: Record<keyof typeof publicQueries, () => Promise<unknown>> = {
  listPublishedPosts: () => publicQueries.listPublishedPosts(db, { limit: 1000 }),
  getPublishedPost: () => publicQueries.getPublishedPost(db, 'canary-draft-do-not-publish'),
  // Null for a draft: not even its existence is confirmed.
  getPublishedLikeCount: async () => {
    const count = await publicQueries.getPublishedLikeCount(db, 'canary-draft-do-not-publish');
    return count === null ? null : 'CANARY';
  },
  listCategories: () => publicQueries.listCategories(db),
  listPublishedPostsInCategory: async () => [
    await publicQueries.listPublishedPostsInCategory(db, 5, { limit: 1000 }),
    await publicQueries.listPublishedPostsInCategory(db, 1, { limit: 1000 }),
  ],
  // The canary is linked to post 1 (outgoing) and post 2 (incoming); its own connections must be empty too.
  listPublishedConnections: async () => [
    await publicQueries.listPublishedConnections(db, 1),
    await publicQueries.listPublishedConnections(db, 2),
    await publicQueries.listPublishedConnections(db, 4),
  ],
  // Ids count too: an edge or filing that names the draft's id (4) would reveal it.
  listPublishedGraph: async () => {
    const { nodes, edges, filed } = await publicQueries.listPublishedGraph(db);
    const leaks = nodes.some((n) => n.id === 4) || edges.some((e) => e.from === 4 || e.to === 4) || filed.some((f) => f.postId === 4);
    return [nodes, edges, leaks ? 'CANARY' : null];
  },
};

describe('draft isolation', () => {
  it('has a probe for every public query', () => {
    expect(Object.keys(probes).sort()).toEqual(Object.keys(publicQueries).sort());
  });

  it.each(Object.keys(probes) as (keyof typeof probes)[])('%s never returns the canary draft', async (name) => {
    const result = JSON.stringify(await probes[name]());
    expect(result).not.toMatch(CANARY);
  });

  it('the canary really is in the database (the probes are meaningful)', async () => {
    const { posts } = await import('../../src/db/schema');
    expect(JSON.stringify(await db.select().from(posts))).toMatch(CANARY);
  });
});
