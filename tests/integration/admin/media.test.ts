import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createMigratedDb } from '../../helpers/d1';
import type { Db } from '../../../src/db/client';
import { listMedia, updateMediaAlt } from '../../../src/db/queries/admin/media';
import { uploadMedia } from '../../../src/server/github-media';

let db: Db;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ db, dispose } = await createMigratedDb({ seed: true }));
});
afterAll(() => dispose());

const target = { token: 't', repo: 'owner/repo', branch: 'main' };
const jpeg = readFileSync('src/assets/media/seed/star-lattice.jpg');
const file = (bytes: Uint8Array<ArrayBuffer>, name = 'Samarkand Map.jpg') => new File([bytes], name);
const github = (status: number) => {
  const calls: string[] = [];
  const fetchFn = (async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify({ message: 'nope' }), { status });
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
};
const paths = async () => (await listMedia(db)).map((m) => m.media.path);

describe('uploadMedia', () => {
  it('commits the image, then adds it to the library with its alt text', async () => {
    const gh = github(201);
    // A different file than the seed's (one changed byte), so its content-addressed path is new.
    const bytes = new Uint8Array(jpeg);
    bytes[bytes.length - 3] ^= 1;
    const row = await uploadMedia(db, target, file(bytes), 'A map of Samarkand', gh.fetchFn);
    expect(row.path).toMatch(/^src\/assets\/media\/\d{4}\/samarkand-map-[0-9a-f]{8}\.jpg$/);
    expect(row.alt).toBe('A map of Samarkand');
    expect(gh.calls).toHaveLength(1);
    expect(await paths()).toContain(row.path);
    await expect(uploadMedia(db, target, file(bytes, 'other name.jpg'), 'x', gh.fetchFn)).resolves.toBeDefined(); // different name → different path
    await expect(uploadMedia(db, target, file(bytes), 'again', gh.fetchFn)).rejects.toMatchObject({ code: 'duplicate_media' });
    expect(gh.calls).toHaveLength(2); // the duplicate never reached GitHub
  });

  it('stores nothing when GitHub refuses, the file is not an image, or uploads are not configured', async () => {
    const before = await paths();
    const gh = github(401);
    const bytes = new Uint8Array(jpeg);
    bytes[bytes.length - 3] ^= 2;
    await expect(uploadMedia(db, target, file(bytes), 'x', gh.fetchFn)).rejects.toMatchObject({ code: 'upload_failed' });
    await expect(uploadMedia(db, target, file(new TextEncoder().encode('<svg onload="alert(1)"/>'), 'x.svg'), 'x', gh.fetchFn)).rejects.toMatchObject({ code: 'unsupported_image' });
    await expect(uploadMedia(db, null, file(bytes), 'x', gh.fetchFn)).rejects.toMatchObject({ code: 'upload_failed' });
    expect(gh.calls).toHaveLength(1);
    expect(await paths()).toEqual(before);
  });
});

describe('media library', () => {
  it('counts cover uses and requires alt text', async () => {
    const seed = (await listMedia(db)).find((m) => m.media.id === 1)!;
    expect(seed.coverUses).toBe(1);
    await expect(updateMediaAlt(db, 1, '  ')).rejects.toMatchObject({ code: 'missing_alt' });
    await expect(updateMediaAlt(db, 999, 'x')).rejects.toMatchObject({ code: 'not_found' });
  });
});
