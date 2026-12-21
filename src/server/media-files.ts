/**
 * Media files live in the repository under MEDIA_DIR (ADR-003) and are optimized by Astro at build time.
 * A media row whose file isn't in this checkout (uploaded since the last `git pull`) resolves to null.
 */
import type { ImageMetadata } from 'astro';

export const MEDIA_DIR = 'src/assets/media';
export const MEDIA_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'avif'] as const;

// The glob pattern must be a literal (Vite resolves it at build time); keep it in step with the constants above.
const files = import.meta.glob<{ default: ImageMetadata }>('/src/assets/media/**/*.{jpg,jpeg,png,webp,avif}');

/** The optimizable image for a media path, or null if the file is not in this checkout. */
export async function loadMediaImage(path: string): Promise<ImageMetadata | null> {
  const load = files[`/${path}`];
  if (load) return (await load()).default;
  console.warn(`[media] ${path} is not in this checkout (pull the latest commits); rendering without it.`);
  return null;
}
