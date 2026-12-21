/** Zod shapes for the post forms (src/pages/admin/posts/). Enum values come from src/db/schema.ts. */
import { z } from 'zod';
import { COVER_STYLES, POST_ACCENTS, POST_LANGS, POST_LAYOUTS, POST_THEMES } from '../../db/schema';
import { slugify } from '../../domain/slug';
import { id, idList, optionalText, requiredText } from '../forms';

const title = requiredText.max(300);
const lang = z.enum(POST_LANGS);
/** Textareas submit CRLF line breaks; bodies are stored with LF. */
const markdown = z
  .string()
  .max(200_000)
  .transform((v) => v.replace(/\r\n?/g, '\n'));
const optionalId = z.union([z.literal(''), id]).transform((v) => (v === '' ? null : v));

export const newPostSchema = z.object({ title, lang }).transform((d) => ({ ...d, slug: slugify(d.title), subtitle: null, excerpt: null, body: '' }));

export const postSchema = z
  .object({
    title,
    /** Empty: generated from the title. */
    slug: optionalText,
    subtitle: optionalText,
    excerpt: optionalText,
    body: markdown,
    lang,
    /** YYYY-MM-DD (UTC); empty: set when the post is published. */
    publishedOn: z.union([z.literal(''), z.iso.date()]),
    categoryIds: idList,
    coverMediaId: optionalId,
    coverStyle: z.enum(COVER_STYLES),
    layout: z.enum(POST_LAYOUTS),
    accent: z.enum(POST_ACCENTS),
    theme: z.enum(POST_THEMES),
  })
  .transform(({ slug, publishedOn, categoryIds, ...rest }) => ({
    ...rest,
    slug: slug ?? slugify(rest.title),
    publishedOn: publishedOn || null,
    categoryIds,
  }));

/** The day as stored: unchanged keeps the original time of day; a new day starts at midnight UTC. */
export function publicationDate(day: string | null, current: Date | null): Date | null {
  if (!day) return null;
  if (current && current.toISOString().slice(0, 10) === day) return current;
  return new Date(`${day}T00:00:00Z`);
}
