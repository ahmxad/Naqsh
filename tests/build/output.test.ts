// Checks the production build artifact (run `npm run build` first).
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const out = '.cloudflare/output/v1/workers/default';
const assets = join(out, 'assets');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('production build', () => {
  it('exists', () => {
    expect(existsSync(join(assets, 'index.html')), 'run `npm run build` first').toBe(true);
  });

  const files = existsSync(assets) ? walk(assets) : [];

  it('deploys only the bindings we chose (D1, no KV sessions, no Images)', () => {
    const config = JSON.parse(readFileSync(join(out, 'worker.config.json'), 'utf8'));
    const types = Object.values(config.env as Record<string, { type: string }>).map((b) => b.type);
    expect(config.env.DB).toMatchObject({ type: 'd1' });
    expect(types).not.toContain('kv');
    expect(types).not.toContain('images');
  });

  it('home page has the accessibility/SEO basics', () => {
    const html = readFileSync(join(assets, 'index.html'), 'utf8');
    expect(html).toMatch(/<html[^>]*\blang="[a-z]{2}/);
    expect(html).toMatch(/<meta charset="utf-8"/i);
    expect(html).toMatch(/<meta name="viewport"/);
    expect(html).toMatch(/<title>[^<]+<\/title>/);
    expect(html).toMatch(/<main[\s>]/);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });

  it('leaks no local paths, dev attributes, source maps or env files', () => {
    expect(files.filter((f) => /\.map$|\.dev\.vars|\.env/.test(f))).toEqual([]);
    for (const f of files.filter((f) => /\.(html|js|css|json)$/.test(f))) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/data-astro-source-file|\/home\/|\/Users\/|[A-Z]:\\\\/);
    }
  });

  it('stays within the client JavaScript budget (≤ 15 KB gzipped total, CLAUDE.md §7)', () => {
    const gz = files.filter((f) => f.endsWith('.js')).reduce((n, f) => n + gzipSync(readFileSync(f)).length, 0);
    expect(gz).toBeLessThanOrEqual(15 * 1024);
  });

  it('serves hashed assets with immutable caching', () => {
    expect(readFileSync(join(assets, '_headers'), 'utf8')).toMatch(/\/_astro\/\*\s+Cache-Control: public, max-age=31536000, immutable/);
  });
});
