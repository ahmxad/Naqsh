import { describe, expect, it } from 'vitest';
import { isValidSlug, slugify, SLUG_MAX_LENGTH } from '../../src/domain/slug';

describe('slugify', () => {
  it.each([
    ['The House of Wisdom', 'the-house-of-wisdom'],
    ['Ibn Khaldūn’s Muqaddimah', 'ibn-khalduns-muqaddimah'],
    ['Ṣalāḥ al-Dīn & the Third Crusade (1189–1192)', 'salah-al-din-the-third-crusade-1189-1192'],
    ['  --Siege   of Baghdad, 1258!  ', 'siege-of-baghdad-1258'],
    ['بيت الحكمة', 'بيت-الحكمة'],
    ['اِبْنُ خَلْدُون', 'ابن-خلدون'],
    ['Ἀλέξανδρος ὁ Μέγας', 'αλεξανδρος-ο-μεγας'],
    ['', ''],
    ['!!!', ''],
  ])('%j → %j', (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it('caps length without leaving a trailing hyphen', () => {
    const slug = slugify('word '.repeat(40));
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX_LENGTH);
    expect(slug.endsWith('-')).toBe(false);
  });

  it('always produces valid slugs from non-empty input', () => {
    for (const s of ['A B', 'Ibn Khaldūn', 'بيت الحكمة', 'Zoë 1066']) expect(isValidSlug(slugify(s))).toBe(true);
  });
});

describe('isValidSlug', () => {
  it.each(['a', 'the-house-of-wisdom', 'بيت-الحكمة', '1258'])('accepts %j', (s) => expect(isValidSlug(s)).toBe(true));
  it.each(['', 'Upper', 'double--hyphen', '-lead', 'trail-', 'with space', 'a/b', 'x'.repeat(SLUG_MAX_LENGTH + 1)])('rejects %j', (s) =>
    expect(isValidSlug(s)).toBe(false),
  );
});
