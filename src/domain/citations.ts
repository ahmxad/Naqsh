/**
 * Notes are footnotes and citations in one model: a note may cite a source (with a locator)
 * and/or carry commentary. Article Markdown references notes as `[^key]`; numbers are derived
 * from first appearance, never stored.
 */

export const NOTE_KEY_PATTERN = /^[A-Za-z0-9_-]+$/;
const NOTE_REF = /\[\^([A-Za-z0-9_-]+)\](?!:)/g;

/** Strip fenced code blocks and inline code so `[^x]` inside code is not a reference. */
function withoutCode(markdown: string): string {
  return markdown.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, '').replace(/`[^`\n]*`/g, '');
}

/** Note keys in order of first reference. */
export function noteRefs(markdown: string): string[] {
  return [...new Set([...withoutCode(markdown).matchAll(NOTE_REF)].map((m) => m[1]))];
}

export interface NumberedNotes<T extends { key: string }> {
  /** Referenced notes with their display number (1-based, by first reference). */
  numbered: (T & { number: number })[];
  /** Keys referenced in the text that have no note — a content-integrity error. */
  missing: string[];
  /** Notes that the text never references — a content-integrity warning. */
  unused: T[];
}

export function numberNotes<T extends { key: string }>(markdown: string, notes: readonly T[]): NumberedNotes<T> {
  const byKey = new Map(notes.map((n) => [n.key, n]));
  const refs = noteRefs(markdown);
  const numbered: (T & { number: number })[] = [];
  const missing: string[] = [];
  for (const key of refs) {
    const note = byKey.get(key);
    if (note) numbered.push({ ...note, number: numbered.length + 1 });
    else missing.push(key);
  }
  const referenced = new Set(refs);
  return { numbered, missing, unused: notes.filter((n) => !referenced.has(n.key)) };
}

/** "Bloom, Jonathan M." → "Bloom, Jonathan M", for text the citation follows with its own period. */
export const withoutFinalPeriod = (text: string) => text.replace(/\.$/, '');

export interface BibliographySource {
  id: number;
  kind: 'primary' | 'secondary';
  title: string;
  authors: string | null;
}

/** Distinct cited sources, split primary/secondary, sorted by author then title. */
export function bibliography<S extends BibliographySource>(sources: readonly (S | null | undefined)[]) {
  const unique = [...new Map(sources.filter((s): s is S => !!s).map((s) => [s.id, s])).values()];
  const sortKey = (s: S) => (s.authors ?? s.title).toLocaleLowerCase();
  unique.sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || a.title.localeCompare(b.title));
  return { primary: unique.filter((s) => s.kind === 'primary'), secondary: unique.filter((s) => s.kind === 'secondary') };
}
