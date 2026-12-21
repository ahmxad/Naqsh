/**
 * Article Markdown → HTML, run at build time. On top of GFM:
 *   [^key]                      note reference → numbered link to the note (numbers from citations.ts)
 *   > [!fact] / > [!interpretation]   marks a passage as documented fact or as interpretation
 *   a YouTube URL alone on a line     click-to-load facade (youtube-nocookie.com), a plain link without JS
 * Raw HTML is escaped and unsafe link protocols are dropped, so a body can never inject markup or script.
 */
import { Marked } from 'marked';
import { youtubeId, youtubeWatchUrl } from './youtube';

export const CLAIM_KINDS = ['fact', 'interpretation'] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];

export interface BodyOptions {
  /** Note key → display number, from numberNotes(). Unknown keys stay as literal text. */
  noteNumbers: ReadonlyMap<string, number>;
  /** id of the notes section heading; references are described by it ("1, Notes"). */
  notesHeadingId: string;
  claimLabels: Record<ClaimKind, string>;
  videoLabel: string;
}

export interface RenderedBody {
  html: string;
  /** Note key → ids of every reference to it, in order, for the notes' back-links. */
  refIds: Map<string, string[]>;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

const SAFE_HREF = /^(?:https?:|mailto:|\/(?!\/)|#)/i;
const CLAIM_MARKER = /^\s*>\s*\[!(fact|interpretation)\]/i;


export function renderBody(markdown: string, options: BodyOptions): RenderedBody {
  const refIds = new Map<string, string[]>();
  const marked = new Marked({
    gfm: true,
    extensions: [
      {
        name: 'noteRef',
        level: 'inline',
        start: (src: string) => {
          const at = src.indexOf('[^');
          return at === -1 ? undefined : at;
        },
        tokenizer(src: string) {
          const match = /^\[\^([A-Za-z0-9_-]+)\](?!:)/.exec(src);
          if (match) return { type: 'noteRef', raw: match[0], key: match[1] };
        },
        renderer(token) {
          const number = options.noteNumbers.get(token.key);
          if (number === undefined) return escapeHtml(token.raw);
          const ids = refIds.get(token.key) ?? [];
          const id = `ref-${token.key}-${ids.length + 1}`;
          refIds.set(token.key, [...ids, id]);
          return `<sup class="note-ref"><a href="#note-${token.key}" id="${id}" aria-describedby="${options.notesHeadingId}">${number}</a></sup>`;
        },
      },
    ],
    renderer: {
      html: ({ text }) => escapeHtml(text),
      // The page owns the only h1, so a body "# Heading" becomes an h2 like "## Heading".
      heading({ tokens, depth }) {
        const level = Math.max(depth, 2);
        return `<h${level}>${this.parser.parseInline(tokens)}</h${level}>\n`;
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        if (!SAFE_HREF.test(href)) return text;
        return `<a href="${escapeHtml(href)}"${title ? ` title="${escapeHtml(title)}"` : ''}>${text}</a>`;
      },
      // shortcut: same-origin images only, without width/height or srcset (covers are responsive, see ArticleCover);
      // when articles need inline figures, resolve a `media:<id>` URL to a responsive image at build.
      image({ href, text }) {
        return href.startsWith('/') && !href.startsWith('//')
          ? `<img src="${escapeHtml(href)}" alt="${escapeHtml(text)}" loading="lazy" decoding="async">`
          : escapeHtml(text);
      },
      paragraph({ tokens, text }) {
        const id = youtubeId(text);
        if (id) {
          return `<figure class="video"><a class="video-facade" href="${youtubeWatchUrl(id)}" data-youtube-id="${id}">${escapeHtml(options.videoLabel)}</a></figure>\n`;
        }
        return `<p>${this.parser.parseInline(tokens)}</p>\n`;
      },
      blockquote({ tokens, raw }) {
        const body = this.parser.parse(tokens);
        const kind = CLAIM_MARKER.exec(raw)?.[1].toLowerCase() as ClaimKind | undefined;
        if (!kind) return `<blockquote>\n${body}</blockquote>\n`;
        const content = body.replace(/^<p>\s*\[!(?:fact|interpretation)\]\s*/i, '<p>').replace(/^<p><\/p>\n?/, '');
        return `<div class="claim" data-claim="${kind}"><p class="claim-label" dir="auto">${escapeHtml(options.claimLabels[kind])}</p>\n${content}</div>\n`;
      },
    },
  });
  return { html: marked.parse(markdown, { async: false }), refIds };
}
