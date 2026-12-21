import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb } from '../../helpers/d1';
import type { Db } from '../../../src/db/client';
import { listConnections, listRelationTypes } from '../../../src/db/queries/admin/connections';

let db: Db;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ db, dispose } = await createMigratedDb({ seed: true }));
});
afterAll(() => dispose());

describe('listConnections (admin)', () => {
  it('lists both directions, labelled from this post, drafts included', async () => {
    const rows = (await listConnections(db, 1)).map((c) => [c.direction, c.label, c.post.slug, c.post.status]);
    // Seed: 2 → 1 predecessor (seen from 1: incoming, inverse label), 1 → 3 related civilization, 1 → 4 (canary draft).
    expect(rows).toEqual(
      expect.arrayContaining([
        ['incoming', 'Consequence', 'mongol-siege-of-baghdad-1258', 'published'],
        ['outgoing', 'Related civilization', 'ابن-خلدون-والمقدمة', 'published'],
        ['outgoing', 'Related event', 'canary-draft-do-not-publish', 'draft'],
      ]),
    );
    expect(rows).toHaveLength(3);
  });

  it('lists every connection kind', async () => {
    expect((await listRelationTypes(db)).length).toBeGreaterThanOrEqual(5);
  });
});
