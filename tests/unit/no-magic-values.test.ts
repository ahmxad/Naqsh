import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractCss, findMagicValues } from '../helpers/magic-values';

const TOKENS = join('src', 'styles', 'tokens.css');

describe('magic-value checker', () => {
  it('flags raw visual values', () => {
    const bad = ['color: #fff;', 'color: rgb(0 0 0);', 'padding: 12px;', 'transition: color 200ms;', "font-family: 'Inter';", 'font-weight: 700;', 'z-index: 10;', '@media (min-width: 40rem) {'];
    for (const line of bad) expect(findMagicValues(line), line).not.toEqual([]);
  });

  it('allows tokens, zero, percentages and page-height idioms', () => {
    const good = ['color: var(--color-text);', 'font-family: var(--font-ui);', 'font-family:var(--font-body);', 'margin: 0;', 'transform: translateY(-200%);', 'min-height: 100dvh;', 'padding: var(--space-1) var(--space-4);'];
    for (const line of good) expect(findMagicValues(line), line).toEqual([]);
  });

  it('reads <style> blocks and style attributes from .astro files', () => {
    const astro = '<p style="color: #000">x</p>\n<style>\n  a { margin: 4px; }\n</style>';
    expect(findMagicValues(extractCss('x.astro', astro))).toHaveLength(2);
  });
});

describe('src/ uses design tokens only (CLAUDE.md §5)', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .map((f) => join('src', f))
    .filter((f) => /\.(css|astro)$/.test(f) && f !== TOKENS);

  it('has files to check', () => expect(files.length).toBeGreaterThan(0));

  it.each(files)('%s', (file) => {
    expect(findMagicValues(extractCss(file, readFileSync(file, 'utf8')))).toEqual([]);
  });
});
