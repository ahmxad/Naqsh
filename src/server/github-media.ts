/**
 * Media upload (ADR-003): the dashboard commits the image to this repository through the GitHub contents API,
 * and the next build optimizes it. The token is a fine-grained PAT limited to this repo with Contents: read/write,
 * stored as the GITHUB_MEDIA_TOKEN secret (.dev.vars locally).
 */
import type { Db } from '../db/client';
import { createMedia, findMediaByPath } from '../db/queries/admin/media';
import { DomainError } from '../domain/errors';
import { slugify } from '../domain/slug';
import { MEDIA_DIR, MEDIA_EXTENSIONS } from './media-files';

export type MediaExtension = (typeof MEDIA_EXTENSIONS)[number];

/** Originals stay in the repo (GitHub recommends repos under 1 GB); the build serves optimized copies. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export interface GitHubTarget {
  token: string;
  /** owner/name */
  repo: string;
  branch: string;
}

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) => signature.every((b, i) => bytes[offset + i] === b);
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

/** The image format from the file's leading bytes; the browser-supplied name and type are not trusted. */
export function detectImageType(bytes: Uint8Array): MediaExtension | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return 'webp';
  if (startsWith(bytes, ascii('ftypavif'), 4) || startsWith(bytes, ascii('ftypavis'), 4)) return 'avif';
  return null;
}

/** Content-addressed path, e.g. src/assets/media/2026/house-of-wisdom-1a2b3c4d.jpg: re-uploading the same file gives the same path. */
export async function mediaPath(fileName: string, bytes: Uint8Array<ArrayBuffer>, ext: MediaExtension, now = new Date()): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hash = [...digest.slice(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const base = slugify(fileName.replace(/\.[^.]*$/, ''), 60) || 'image';
  return `${MEDIA_DIR}/${now.getUTCFullYear()}/${base}-${hash}.${ext}`;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // Chunked: String.fromCharCode with millions of arguments overflows the stack.
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Create the file in one commit on the target branch. Fails (DomainError) if GitHub refuses, e.g. the path exists. */
export async function commitImage(target: GitHubTarget, path: string, bytes: Uint8Array, fetchFn: typeof fetch = fetch): Promise<void> {
  const url = `https://api.github.com/repos/${target.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  const response = await fetchFn(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${target.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'naqsh-dashboard',
    },
    body: JSON.stringify({ message: `chore(media): add ${path}\n\nUploaded from the Naqsh dashboard.`, content: toBase64(bytes), branch: target.branch }),
  });
  if (!response.ok) {
    const detail = ((await response.json().catch(() => null)) as { message?: string } | null)?.message ?? response.statusText;
    throw new DomainError('upload_failed', `GitHub refused the upload (${response.status}: ${detail}).`);
  }
}

/** The upload target from the Worker's env, or null when no token is configured. */
export function githubTarget(env: { GITHUB_MEDIA_TOKEN?: string; GITHUB_REPO: string; GITHUB_BRANCH: string }): GitHubTarget | null {
  return env.GITHUB_MEDIA_TOKEN ? { token: env.GITHUB_MEDIA_TOKEN, repo: env.GITHUB_REPO, branch: env.GITHUB_BRANCH } : null;
}

/** Validate the image, commit it to the repository, then add it to the library. Nothing is stored if GitHub refuses. */
export async function uploadMedia(db: Db, target: GitHubTarget | null, file: File, alt: string, fetchFn: typeof fetch = fetch) {
  if (!target) throw new DomainError('upload_failed', 'Uploads are not configured: add GITHUB_MEDIA_TOKEN to .dev.vars (see README).');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = detectImageType(bytes);
  if (!ext) throw new DomainError('unsupported_image', 'Upload a JPEG, PNG, WebP or AVIF image.');
  const path = await mediaPath(file.name, bytes, ext);
  if (await findMediaByPath(db, path)) throw new DomainError('duplicate_media', 'This image is already in the library.');
  await commitImage(target, path, bytes, fetchFn);
  // shortcut: if this insert fails after the commit, the file sits unused in the repo (harmless: unreferenced files aren't built).
  return createMedia(db, { path, alt });
}
