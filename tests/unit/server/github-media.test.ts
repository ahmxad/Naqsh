import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { commitImage, detectImageType, mediaPath } from '../../../src/server/github-media';

const jpeg = new Uint8Array(readFileSync('src/assets/media/seed/star-lattice.jpg'));
const bytes = (...parts: (number[] | string)[]) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe('detectImageType', () => {
  it.each([
    ['jpg', jpeg],
    ['png', bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])],
    ['webp', bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 ')],
    ['avif', bytes([0, 0, 0, 0x1c], 'ftypavif')],
  ])('recognizes %s by its leading bytes', (ext, data) => {
    expect(detectImageType(data)).toBe(ext);
  });

  it.each([
    ['SVG (can carry script)', bytes('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')],
    ['HTML', bytes('<!doctype html>')],
    ['GIF', bytes('GIF89a')],
    ['an empty file', new Uint8Array()],
  ])('rejects %s', (_label, data) => {
    expect(detectImageType(data)).toBeNull();
  });
});

describe('mediaPath', () => {
  const now = new Date('2026-12-21T00:00:00Z');
  it('slugifies the name and adds a content hash under the year', async () => {
    expect(await mediaPath('House of Wisdom (1).JPG', jpeg, 'jpg', now)).toMatch(/^src\/assets\/media\/2026\/house-of-wisdom-1-[0-9a-f]{8}\.jpg$/);
  });
  it('gives identical files the same path and different files different paths', async () => {
    expect(await mediaPath('a.jpg', jpeg, 'jpg', now)).toBe(await mediaPath('a.jpg', jpeg.slice(), 'jpg', now));
    expect(await mediaPath('a.jpg', jpeg, 'jpg', now)).not.toBe(await mediaPath('a.jpg', jpeg.slice(1), 'jpg', now));
  });
  it('never lets the file name escape the media folder', async () => {
    expect(await mediaPath('../../.github/workflows/x.yml', jpeg, 'jpg', now)).toMatch(/^src\/assets\/media\/2026\/github-workflows-x-[0-9a-f]{8}\.jpg$/);
    expect(await mediaPath('....jpg', jpeg, 'jpg', now)).toMatch(/\/image-[0-9a-f]{8}\.jpg$/);
  });
});

describe('commitImage', () => {
  const target = { token: 'test-token', repo: 'owner/repo', branch: 'main' };

  it('PUTs the base64 file to the contents API on the branch', async () => {
    const calls: [string, RequestInit][] = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response('{}', { status: 201 });
    }) as typeof fetch;
    await commitImage(target, 'src/assets/media/2026/a b.jpg', jpeg, fake);
    const [url, init] = calls[0];
    expect(url).toBe('https://api.github.com/repos/owner/repo/contents/src/assets/media/2026/a%20b.jpg');
    expect(init.method).toBe('PUT');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-token');
    const body = JSON.parse(init.body as string);
    expect(body.branch).toBe('main');
    expect(body.message).toMatch(/^chore\(media\): add src\/assets\/media\/2026\/a b\.jpg/);
    expect(new Uint8Array(Buffer.from(body.content, 'base64'))).toEqual(jpeg);
  });

  it('turns a refusal into a domain error with GitHub’s reason', async () => {
    const fake = (async () => new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 })) as unknown as typeof fetch;
    await expect(commitImage(target, 'x.jpg', jpeg, fake)).rejects.toMatchObject({ code: 'upload_failed', message: /401: Bad credentials/ });
  });
});
