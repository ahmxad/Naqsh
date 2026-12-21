import { describe, expect, it } from 'vitest';
import { bibliography, noteRefs, numberNotes } from '../../src/domain/citations';

const body = `Baghdad's library grew under al-Ma'mun.[^fihrist] Translators worked from Greek and Syriac.[^gutas]

Later accounts repeat the claim.[^fihrist]

\`[^not-a-ref]\` stays code, and so does:

\`\`\`md
[^also-code]
\`\`\`

A missing note.[^ghost]

[^fihrist]: definition lines are not references`;

describe('noteRefs', () => {
  it('returns unique keys by first appearance, ignoring code and definitions', () => {
    expect(noteRefs(body)).toEqual(['fihrist', 'gutas', 'ghost']);
  });
  it('handles Arabic text around references', () => {
    expect(noteRefs('قال ابن خلدون[^muqaddimah] في المقدمة.')).toEqual(['muqaddimah']);
  });
});

describe('numberNotes', () => {
  it('numbers by first reference and reports missing and unused notes', () => {
    const notes = [{ key: 'gutas' }, { key: 'fihrist' }, { key: 'orphan' }];
    const result = numberNotes(body, notes);
    expect(result.numbered.map((n) => [n.key, n.number])).toEqual([['fihrist', 1], ['gutas', 2]]);
    expect(result.missing).toEqual(['ghost']);
    expect(result.unused.map((n) => n.key)).toEqual(['orphan']);
  });
});

describe('bibliography', () => {
  it('deduplicates sources, splits by kind and sorts by author then title', () => {
    const fihrist = { id: 1, kind: 'primary' as const, title: 'Kitāb al-Fihrist', authors: 'Ibn al-Nadīm' };
    const gutas = { id: 2, kind: 'secondary' as const, title: 'Greek Thought, Arabic Culture', authors: 'Gutas, Dimitri' };
    const kennedy = { id: 3, kind: 'secondary' as const, title: 'The Court of the Caliphs', authors: 'Kennedy, Hugh' };
    const result = bibliography([kennedy, fihrist, gutas, fihrist, null]);
    expect(result.primary).toEqual([fihrist]);
    expect(result.secondary.map((s) => s.id)).toEqual([2, 3]);
  });
});
