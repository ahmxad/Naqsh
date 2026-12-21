// Checks the production build artifact (run `npm run build` first).
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { site } from '../../src/config/site.config';
import { routes } from '../../src/config/routes';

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

  it('home page uses the site config and a working skip link', () => {
    const html = readFileSync(join(assets, 'index.html'), 'utf8');
    expect(html).toContain(`<html lang="${site.lang}" dir="${site.dir}"`);
    expect(html).toContain(`<meta name="description" content="${site.description}"`);
    // The skip link is the first link in <body> and its target exists.
    const body = html.slice(html.indexOf('<body'));
    expect(body.match(/<a [^>]*>/)?.[0]).toMatch(/href="#main"/);
    expect(html).toMatch(/<main[^>]*\bid="main"/);
  });

  it('makes no third-party requests (fonts and assets are self-hosted)', () => {
    // Requests come from src=, url() and <link> tags; <a href> and canonical/alternate links are not fetched.
    const external = /^(?:https?:)?\/\//;
    for (const f of files.filter((f) => /\.(html|css)$/.test(f))) {
      const text = readFileSync(f, 'utf8');
      const fetched = [
        ...[...text.matchAll(/\ssrc="([^"]*)"/g)].map((m) => m[1]),
        ...[...text.matchAll(/url\(\s*['"]?([^'")]*)/g)].map((m) => m[1]),
        ...[...text.matchAll(/<link\b[^>]*>/g)]
          .filter((m) => !/\srel="(?:canonical|alternate)"/.test(m[0]))
          .map((m) => /\shref="([^"]*)"/.exec(m[0])?.[1] ?? ''),
      ];
      expect(fetched.filter((u) => external.test(u)), f).toEqual([]);
    }
  });

  it('ships self-hosted woff2 fonts within budget (≤ 120 KB each)', () => {
    const fonts = files.filter((f) => /\.(woff2?|ttf|otf)$/.test(f));
    expect(fonts.length).toBeGreaterThan(0);
    for (const f of fonts) {
      expect(f).toMatch(/\.woff2$/);
      expect(statSync(f).size, f).toBeLessThanOrEqual(120 * 1024);
    }
  });

  it('stays within the CSS budget (≤ 20 KB gzipped total)', () => {
    const gz = files.filter((f) => f.endsWith('.css')).reduce((n, f) => n + gzipSync(readFileSync(f)).length, 0);
    expect(gz).toBeLessThanOrEqual(20 * 1024);
  });

  it('does not ship the dev-only style guide', () => {
    expect(files.some((f) => f.includes(routes.styleGuide().slice(1)))).toBe(false);
  });

  it('serves hashed assets with immutable caching', () => {
    expect(readFileSync(join(assets, '_headers'), 'utf8')).toMatch(/\/_astro\/\*\s+Cache-Control: public, max-age=31536000, immutable/);
  });
});
