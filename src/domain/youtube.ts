/** YouTube embeds are rebuilt from a validated video id only — never from stored iframe HTML (CLAUDE.md §8). Client-safe. */
export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_URL = /^https?:\/\/(?:www\.|m\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])\S*$/;

/** The 11-character video id of a YouTube URL, or null. */
export function youtubeId(url: string): string | null {
  return YOUTUBE_URL.exec(url.trim())?.[1] ?? null;
}

export const youtubeEmbedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`;
export const youtubeWatchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
