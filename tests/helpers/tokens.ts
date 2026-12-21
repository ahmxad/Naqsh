import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Custom properties declared in the first `selector { … }` block. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`tokens.css has no ${selector} block`);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

/** Resolve light-dark(a, b) and var(--x) references for one scheme. */
function resolve(tokens: Record<string, string>, scheme: 0 | 1): Record<string, string> {
  const value = (v: string): string =>
    v
      .replace(/light-dark\(\s*([^,()]+(?:\([^()]*\))?)\s*,\s*([^,()]+(?:\([^()]*\))?)\s*\)/g, (_, a, b) => (scheme ? b : a).trim())
      .replace(/var\((--[a-z0-9-]+)\)/g, (ref, name) => (name in tokens ? value(tokens[name]) : ref));
  return Object.fromEntries(Object.entries(tokens).map(([k, v]) => [k, value(v)]));
}

/** Accents a post may choose, from the `[data-accent='…']` blocks (see src/db/schema.ts POST_ACCENTS). */
export const accentNames = () => [...css.matchAll(/\[data-accent='([a-z-]+)'\]/g)].map((m) => m[1]);

/** Resolved token values per color scheme, for the default accent and for every accent override. */
export function tokenSchemes() {
  const root = block(':root');
  const variants: [string, Record<string, string>][] = [
    ['default', root],
    ...accentNames().map((a): [string, Record<string, string>] => [a, { ...root, ...block(`[data-accent='${a}']`) }]),
  ];
  return Object.fromEntries(
    variants.flatMap(([name, tokens]) => [
      [`${name} light`, resolve(tokens, 0)],
      [`${name} dark`, resolve(tokens, 1)],
    ]),
  );
}

/** WCAG 2.x contrast ratio between two #rrggbb colors. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex);
    if (!m) throw new Error(`expected #rrggbb, got ${hex}`);
    const [r, g, b2] = [0, 2, 4].map((i) => {
      const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
