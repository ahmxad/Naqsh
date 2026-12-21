/** Zod shapes for the media library forms. */
import { z } from 'zod';
import { id, requiredText } from '../forms';
import { MAX_UPLOAD_BYTES } from '../github-media';

/** Alt text describes the image for screen readers; it is required (WCAG 1.1.1). */
const alt = requiredText.max(300);

export const uploadSchema = z.object({
  file: z
    .instanceof(File, { message: 'choose an image' })
    .refine((f) => f.size > 0, 'choose an image')
    .refine((f) => f.size <= MAX_UPLOAD_BYTES, `must be ${MAX_UPLOAD_BYTES / 1024 / 1024} MB or smaller`),
  alt,
});

export const altSchema = z.object({ mediaId: id, alt });
