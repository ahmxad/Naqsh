import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMigratedDb } from '../../helpers/d1';
import type { Db } from '../../../src/db/client';
import { countContent, getSiteStatus, listUnfinished, markContentChanged } from '../../../src/db/queries/admin/site';
import { requestRebuild } from '../../../src/server/rebuild';

let db: Db;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ db, dispose } = await createMigratedDb());
});
afterAll(() => dispose());

const hook = (status: number) => {
  const calls: [string, RequestInit][] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push([url, init]);
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
};

describe('rebuild status', () => {
  it('is up to date before any edit, pending after one, and clear after a rebuild request', async () => {
    expect((await getSiteStatus(db)).pending).toBe(false);
    await markContentChanged(db, new Date(Date.now() - 1000));
    expect((await getSiteStatus(db)).pending).toBe(true);

    const ok = hook(200);
    expect(await requestRebuild(db, 'https://hooks.example/deploy', ok.fetchFn)).toMatch(/Rebuild started/);
    expect(ok.calls).toEqual([['https://hooks.example/deploy', { method: 'POST' }]]);
    expect((await getSiteStatus(db)).pending).toBe(false);

    await markContentChanged(db);
    expect((await getSiteStatus(db)).pending).toBe(true);
  });

  it('stays pending when the hook is missing or fails', async () => {
    await expect(requestRebuild(db, undefined)).rejects.toMatchObject({ code: 'rebuild_unavailable' });
    await expect(requestRebuild(db, 'https://hooks.example/deploy', hook(500).fetchFn)).rejects.toMatchObject({ code: 'rebuild_unavailable' });
    expect((await getSiteStatus(db)).pending).toBe(true);
  });
});

describe('overview', () => {
  it('counts content and names what each post still lacks', async () => {
    const seeded = await createMigratedDb({ seed: true });
    try {
      expect(await countContent(seeded.db)).toEqual({ posts: 5, drafts: 1, connections: 4, sources: 6, categories: 8, images: 1 });
      const missing = Object.fromEntries((await listUnfinished(seeded.db)).map((p) => [p.id, p.missing]));
      expect(missing).toMatchObject({ 1: ['cover image'], 5: ['connection'] });
    } finally {
      await seeded.dispose();
    }
  });
});
