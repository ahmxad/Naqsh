import { describe, expect, it } from 'vitest';
import { noteSchema, sourceSchema } from '../../../src/server/schemas/citations';

const source = { kind: 'primary', title: 'Kitāb al-Fihrist', authors: '', publisher: '', published: '', year: '', url: '', archiveUrl: '', accessedAt: '', notes: '' };

describe('sourceSchema', () => {
  it('accepts a minimal source and nulls empty fields', () => {
    expect(sourceSchema.parse(source)).toEqual({ ...source, authors: null, publisher: null, published: null, year: null, url: null, archiveUrl: null, accessedAt: null, notes: null });
  });

  it('accepts BCE years as negative numbers and https links', () => {
    expect(sourceSchema.parse({ ...source, year: '-430', url: 'https://archive.org/details/x' })).toMatchObject({ year: -430, url: 'https://archive.org/details/x' });
  });

  it.each([
    ['a javascript: URL', { url: 'javascript:alert(1)' }],
    ['a data: URL', { archiveUrl: 'data:text/html,<script>alert(1)</script>' }],
    ['a URL without a host', { url: 'https://' }],
    ['an unknown kind', { kind: 'tertiary' }],
    ['a fractional year', { year: '98.5' }],
    ['a malformed access date', { accessedAt: 'yesterday' }],
    ['an empty title', { title: ' ' }],
  ])('rejects %s', (_label, patch) => {
    expect(sourceSchema.safeParse({ ...source, ...patch }).success).toBe(false);
  });
});

describe('noteSchema', () => {
  const note = { key: 'fihrist', sourceId: '1', locator: 'ch. 7', quote: '', text: '' };
  it('accepts a citation without commentary', () => {
    expect(noteSchema.parse(note)).toEqual({ key: 'fihrist', sourceId: 1, locator: 'ch. 7', quote: null, text: null });
  });
  it('accepts commentary without a source', () => {
    expect(noteSchema.parse({ ...note, sourceId: '', text: 'An aside.' })).toMatchObject({ sourceId: null, text: 'An aside.' });
  });
  it('rejects a note with neither source nor text', () => {
    expect(noteSchema.safeParse({ ...note, sourceId: '' }).success).toBe(false);
  });
  it('rejects keys the [^key] syntax cannot reference', () => {
    expect(noteSchema.safeParse({ ...note, key: 'two words' }).success).toBe(false);
    expect(noteSchema.safeParse({ ...note, key: '' }).success).toBe(false);
  });
});
