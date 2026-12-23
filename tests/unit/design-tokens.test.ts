import { describe, expect, it } from 'vitest';
import { accentNames, contrast, tokenSchemes } from '../helpers/tokens';
import { POST_ACCENTS } from '../../src/db/schema';

// WCAG 2.2 AA: 4.5:1 for text (1.4.3), 3:1 for UI components such as focus rings (1.4.11).
const TEXT = 4.5;
const UI = 3;

const pairs: [fg: string, bg: string, min: number][] = [
  ['--color-text', '--color-bg', TEXT],
  ['--color-text', '--color-surface', TEXT],
  ['--color-text', '--color-selection', TEXT],
  ['--color-text-muted', '--color-bg', TEXT],
  ['--color-text-muted', '--color-surface', TEXT],
  ['--color-accent', '--color-bg', TEXT],
  ['--color-accent', '--color-surface', TEXT],
  ['--color-accent-hover', '--color-bg', TEXT],
  ['--color-accent-hover', '--color-surface', TEXT],
  ['--color-on-accent', '--color-accent', TEXT],
  ['--color-fact', '--color-bg', TEXT],
  ['--color-fact', '--color-surface', TEXT],
  ['--color-interpretation', '--color-bg', TEXT],
  ['--color-interpretation', '--color-surface', TEXT],
  ...['--ground-lapis', '--ground-brick', '--ground-tile', '--ground-night', '--ground-accent'].flatMap((ground): [string, string, number][] => [
    ['--on-ground', ground, TEXT],
    ['--on-ground-muted', ground, TEXT],
    ['--gold', ground, TEXT],
    ['--gold-hover', ground, TEXT],
  ]),
  ...['--star-1', '--star-2', '--star-3', '--star-4', '--star-5'].map((star): [string, string, number] => [star, '--ground-lapis', UI]),
  ['--color-focus', '--color-bg', UI],
  ['--color-focus', '--color-surface', UI],
];

describe.each(Object.entries(tokenSchemes()))('%s color scheme', (_scheme, tokens) => {
  it.each(pairs)('%s on %s meets %s:1', (fg, bg, min) => {
    expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(min);
  });
});

describe('per-post accents', () => {
  it('tokens.css styles exactly the accents a post may store (lapis is the default)', () => {
    expect(['lapis', ...accentNames()]).toEqual([...POST_ACCENTS]);
  });
});

describe('motion tokens', () => {
  it('collapse to zero under prefers-reduced-motion', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/styles/tokens.css', 'utf8');
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    const durations = [...css.matchAll(/(--duration-[a-z]+)\s*:/g)].map((m) => m[1]);
    expect(durations.length).toBeGreaterThan(0);
    for (const name of new Set(durations)) expect(reduced).toMatch(new RegExp(`${name}\\s*:\\s*0m?s`));
  });
});

describe('contrast helper', () => {
  it('matches known WCAG values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
});
