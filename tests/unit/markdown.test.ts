import { describe, expect, it } from 'vitest';
import { renderBody, type BodyOptions } from '../../src/domain/markdown';
import { youtubeId } from '../../src/domain/youtube';

const options: BodyOptions = {
  noteNumbers: new Map([['fihrist', 1], ['gutas', 2]]),
  notesHeadingId: 'notes-heading',
  claimLabels: { fact: 'Documented', interpretation: 'Interpretation' },
  videoLabel: 'Play video',
};
const html = (md: string) => renderBody(md, options).html;

describe('note references', () => {
  it('links each reference to its note with a unique id per occurrence', () => {
    const { html: out, refIds } = renderBody('A.[^fihrist] B.[^gutas] C.[^fihrist]', options);
    expect(out).toContain('<sup class="note-ref"><a href="#note-fihrist" id="ref-fihrist-1" aria-describedby="notes-heading">1</a></sup>');
    expect(out).toContain('id="ref-fihrist-2"');
    expect(refIds).toEqual(new Map([['fihrist', ['ref-fihrist-1', 'ref-fihrist-2']], ['gutas', ['ref-gutas-1']]]));
  });

  it('leaves references in code and unknown keys as text', () => {
    const out = html('`[^fihrist]` and [^ghost]\n\n```\n[^gutas]\n```');
    expect(out).not.toContain('note-ref');
    expect(out).toContain('[^ghost]');
  });

  it('works in right-to-left text', () => {
    expect(html('كتب ابن خلدون المقدمة.[^fihrist]')).toContain('المقدمة.<sup class="note-ref">');
  });
});

describe('safety', () => {
  it('escapes raw HTML', () => {
    const out = html('<script>alert(1)</script>\n\nHi <img src=x onerror=alert(1)>');
    expect(out).not.toMatch(/<script|<img/);
    expect(out).toContain('&lt;script&gt;');
  });

  it('drops unsafe link protocols but keeps the text', () => {
    expect(html('[click](javascript:alert(1))')).toBe('<p>click</p>\n');
    expect(html('[x](//evil.example)')).toBe('<p>x</p>\n');
    expect(html('[x](https://example.org/?a=1&b=2)')).toContain('href="https://example.org/?a=1&amp;b=2"');
    expect(html('[x](/articles/a/#note-1)')).toContain('href="/articles/a/#note-1"');
  });

  it('allows same-origin images only', () => {
    expect(html('![Map](/media/map.webp)')).toContain('<img src="/media/map.webp" alt="Map" loading="lazy"');
    expect(html('![Map](https://tracker.example/p.gif)')).toBe('<p>Map</p>\n');
  });

  it('keeps the page h1 unique without skipping heading levels', () => {
    expect(html('# Background')).toBe('<h2>Background</h2>\n');
    expect(html('## Background\n\n### Detail')).toBe('<h2>Background</h2>\n<h3>Detail</h3>\n');
  });
});

describe('fact and interpretation', () => {
  it.each([
    ['> [!fact]\n> The siege began in January 1258.', 'fact', 'Documented'],
    ['> [!Interpretation]\n>\n> The library was likely looted.', 'interpretation', 'Interpretation'],
  ])('%s', (md, kind, label) => {
    const out = html(md);
    expect(out).toContain(`<div class="claim" data-claim="${kind}"><p class="claim-label" dir="auto">${label}</p>`);
    expect(out).not.toContain('[!');
    expect(out).not.toContain('<p></p>');
  });

  it('keeps ordinary blockquotes', () => {
    expect(html('> A quotation.')).toBe('<blockquote>\n<p>A quotation.</p>\n</blockquote>\n');
  });
});

describe('YouTube', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://youtu.be/dQw4w9WgXcQ?t=10', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?list=x&v=dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch?v=short', null],
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ"><script>', 'dQw4w9WgXcQ'],
    ['https://evil.example/watch?v=dQw4w9WgXcQ', null],
  ])('%s → %s', (url, id) => {
    expect(youtubeId(url)).toBe(id);
  });

  it('renders a URL alone on a line as a facade link, rebuilt from the id', () => {
    expect(html('https://youtu.be/dQw4w9WgXcQ?t=10"onmouseover=x')).toBe(
      '<figure class="video"><a class="video-facade" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ" data-youtube-id="dQw4w9WgXcQ">Play video</a></figure>\n',
    );
  });

  it('leaves a YouTube URL inside a sentence as a link', () => {
    expect(html('See https://youtu.be/dQw4w9WgXcQ here.')).not.toContain('video-facade');
  });
});
