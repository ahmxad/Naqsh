/** Zod shapes for a post's Connections tab. */
import { z } from 'zod';
import { id, optionalText } from '../forms';

export const connectSchema = z.object({ toPostId: id, typeId: id, note: optionalText.pipe(z.string().max(500).nullable()) });
export const changeTypeSchema = z.object({ relationId: id, typeId: id });
export const disconnectSchema = z.object({ relationId: id });
