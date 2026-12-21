/** Rules for CLAUDE.md §5: visual values live in tokens.css only. */
const rules: [string, RegExp][] = [
  ['hex color', /#[0-9a-f]{3,8}\b/i],
  ['color function', /\b(rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(/i],
  // Lengths (incl. media-query breakpoints). 100vh/100dvh page-height idioms are allowed.
  ['length', /(?<![\w-])(?!100d?vh\b)\d*\.?\d+(px|rem|em|vw|vh|dvh|svh|lvh|vmin|vmax|ch|ex|pt|cm|mm|in)\b/i],
  ['duration', /(?<![\w-])\d*\.?\d+m?s\b/],
  ['font family', /font-family\s*:(?!\s*(var\(|inherit\b))/i],
  ['font weight', /font-weight\s*:\s*\d/i],
  ['line height', /line-height\s*:\s*\d/i],
  ['z-index', /z-index\s*:\s*-?\d/i],
];

/** CSS a file contributes: whole .css files, or <style> blocks and style attributes in .astro files. */
export function extractCss(path: string, source: string): string {
  const css = path.endsWith('.css')
    ? source
    : [
        ...[...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]),
        ...[...source.matchAll(/style=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map((m) => m[1] ?? m[2]),
      ].join('\n');
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Returns "rule: line" for every violation. */
export function findMagicValues(css: string): string[] {
  return css
    .split('\n')
    .flatMap((line) => rules.filter(([, re]) => re.test(line)).map(([name]) => `${name}: ${line.trim()}`));
}
