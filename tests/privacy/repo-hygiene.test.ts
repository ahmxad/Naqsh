// Secrets and local state must never be committed (CLAUDE.md §8).
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' });
const tracked = git('ls-files', '-z').split('\0').filter(Boolean);

describe('repository hygiene', () => {
  it.each(['.dev.vars', '.dev.vars.production', '.env', '.env.local', '.wrangler/state/x', '.cloudflare/state/x', '.cloudflare/output/x', '.astro/x', 'node_modules/x', 'backups/x.sql'])(
    'git ignores %s',
    (path) => {
      // `git check-ignore` exits non-zero (throws) when the path is NOT ignored.
      expect(git('check-ignore', '--no-index', path).trim()).toBe(path);
    },
  );

  it('tracks no secret or local-state files', () => {
    const forbidden = tracked.filter((f) => /(^|\/)(\.dev\.vars|\.env)(\..*)?$|^(\.(wrangler|cloudflare|astro)|backups)\//.test(f));
    expect(forbidden).toEqual([]);
  });

  it('contains no credential-shaped strings in tracked text files', () => {
    const patterns: [string, RegExp][] = [
      ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
      ['GitHub token', /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}/],
      ['AWS key', /\bAKIA[0-9A-Z]{16}\b/],
      ['Supabase/JWT service key', /\beyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/],
      ['Cloudflare API token assignment', /CLOUDFLARE_API_TOKEN\s*[:=]\s*['"]?[A-Za-z0-9_-]{30,}/],
    ];
    const hits: string[] = [];
    for (const file of tracked) {
      if (file === 'package-lock.json' || /\.(png|jpe?g|gif|webp|avif|woff2?|ico)$/i.test(file)) continue;
      const text = readFileSync(file, 'utf8');
      for (const [label, re] of patterns) if (re.test(text)) hits.push(`${file}: ${label}`);
    }
    expect(hits).toEqual([]);
  });
});
