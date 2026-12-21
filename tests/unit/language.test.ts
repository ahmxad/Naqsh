import { describe, expect, it } from 'vitest';
import { textDirection } from '../../src/domain/language';
import { POST_LANGS } from '../../src/db/schema';

describe('textDirection', () => {
  it.each([['ar', 'rtl'], ['ar-EG', 'rtl'], ['en', 'ltr'], ['en-GB', 'ltr']])('%s → %s', (lang, dir) => {
    expect(textDirection(lang)).toBe(dir);
  });

  it('knows the direction of every post language', () => {
    expect(POST_LANGS.map(textDirection)).toEqual(['ltr', 'rtl']);
  });
});
