/** Zod shapes for the category tree manager. */
import { z } from 'zod';
import { slugify } from '../../domain/slug';
import { id, optionalText, requiredText } from '../forms';

const parentId = z.union([z.literal(''), id]).transform((v) => (v === '' ? null : v));

export const categorySchema = z
  .object({ name: requiredText.max(200), slug: optionalText, description: optionalText, parentId })
  .transform(({ slug, ...rest }) => ({ ...rest, slug: slug ?? slugify(rest.name) }));

export const categoryIdSchema = z.object({ categoryId: id });
export const reorderSchema = categoryIdSchema.extend({ direction: z.enum(['up', 'down']) });
