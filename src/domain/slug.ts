/** Human-readable URL slugs. Letters from any script are kept (Arabic slugs stay Arabic). */

export const SLUG_MAX_LENGTH = 80;
const SLUG_PATTERN = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;

export function slugify(input: string, maxLength = SLUG_MAX_LENGTH): string {
  const slug = input
    .normalize('NFKD')
    // Drop combining marks (Ibn Khaldūn → ibn-khaldun; Arabic harakat are dropped too).
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’ʼ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug.slice(0, maxLength).replace(/-+$/, '');
}

export function isValidSlug(slug: string): boolean {
  return slug.length > 0 && slug.length <= SLUG_MAX_LENGTH && slug === slug.normalize('NFC') && SLUG_PATTERN.test(slug) && slug === slug.toLowerCase();
}
