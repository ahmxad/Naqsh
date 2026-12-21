import { describe, expect, it } from 'vitest';
import { newPostSchema, postSchema, publicationDate } from '../../../src/server/schemas/post';

const valid = {
  title: ' Ibn Khaldūn ',
  slug: '',
  subtitle: '',
  excerpt: 'x',
  body: 'a\r\nb',
  lang: 'en',
  publishedOn: '',
  coverMediaId: '',
  coverStyle: 'banner',
  layout: 'standard',
  accent: 'lapis',
  theme: 'auto',
};

describe('postSchema', () => {
  it('trims, generates the slug from the title, nulls empty fields and normalizes line breaks', () => {
    expect(postSchema.parse(valid)).toEqual({
      title: 'Ibn Khaldūn',
      slug: 'ibn-khaldun',
      subtitle: null,
      excerpt: 'x',
      body: 'a\nb',
      lang: 'en',
      publishedOn: null,
      categoryIds: [],
      coverMediaId: null,
      coverStyle: 'banner',
      layout: 'standard',
      accent: 'lapis',
      theme: 'auto',
    });
  });

  it('keeps an explicit slug and parses ids', () => {
    expect(postSchema.parse({ ...valid, slug: 'custom', coverMediaId: '3', categoryIds: ['1', '2'] })).toMatchObject({ slug: 'custom', coverMediaId: 3, categoryIds: [1, 2] });
  });

  it.each([
    ['an empty title', { title: '  ' }],
    ['an unknown language', { lang: 'fr' }],
    ['an unknown accent', { accent: 'neon' }],
    ['an unknown layout', { layout: 'grid' }],
    ['a malformed date', { publishedOn: '21/12/2026' }],
    ['a non-numeric cover', { coverMediaId: 'x' }],
  ])('rejects %s', (_label, patch) => {
    expect(postSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });
});

describe('newPostSchema', () => {
  it('starts an empty draft with a generated slug', () => {
    expect(newPostSchema.parse({ title: 'ابن خلدون', lang: 'ar' })).toEqual({ title: 'ابن خلدون', lang: 'ar', slug: 'ابن-خلدون', subtitle: null, excerpt: null, body: '' });
  });
});

describe('publicationDate', () => {
  const current = new Date('2026-11-20T09:30:00Z');
  it('keeps the original time when the day is unchanged', () => expect(publicationDate('2026-11-20', current)).toBe(current));
  it('uses midnight UTC for a new day', () => expect(publicationDate('2026-11-21', current)).toEqual(new Date('2026-11-21T00:00:00Z')));
  it('clears the date', () => expect(publicationDate(null, current)).toBeNull());
});
