/** Zod shapes for the source library and a post's notes. */
import { z } from 'zod';
import { SOURCE_KINDS } from '../../db/schema';
import { NOTE_KEY_PATTERN } from '../../domain/citations';
import { id, optionalText, requiredText } from '../forms';

/** Public pages link to these, so only http(s) URLs are accepted (never javascript: or data:). */
const optionalUrl = z.union([z.literal(''), z.url({ protocol: /^https?$/, hostname: z.regexes.domain }).max(2000)]).transform((v) => v || null);
const optionalDate = z.union([z.literal(''), z.iso.date()]).transform((v) => v || null);
const optionalYear = z.union([z.literal(''), z.coerce.number().int().min(-10_000).max(3000)]).transform((v) => (v === '' ? null : v));
const optionalId = z.union([z.literal(''), id]).transform((v) => (v === '' ? null : v));

export const sourceSchema = z.object({
  kind: z.enum(SOURCE_KINDS),
  title: requiredText.max(500),
  authors: optionalText,
  publisher: optionalText,
  published: optionalText,
  year: optionalYear,
  url: optionalUrl,
  archiveUrl: optionalUrl,
  accessedAt: optionalDate,
  notes: optionalText,
});

export const noteSchema = z
  .object({
    key: z.string().trim().regex(NOTE_KEY_PATTERN, 'use letters, numbers, - and _ only').max(60),
    sourceId: optionalId,
    locator: optionalText,
    quote: optionalText,
    text: optionalText,
  })
  .refine((n) => n.sourceId !== null || n.text !== null, { message: 'A note needs a source, some text, or both.', path: ['text'] });
