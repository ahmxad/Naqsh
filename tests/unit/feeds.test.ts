import { describe, expect, it } from 'vitest';
import { rssXml, sitemapXml } from '../../src/domain/feeds';

describe('rssXml', () => {
  const feed = rssXml(
    { title: 'Naqsh', url: 'https://x.example/', description: 'History & more', lang: 'en', selfUrl: 'https://x.example/rss.xml' },
    [{ title: 'Siege <1258>', url: 'https://x.example/articles/a/', description: null, published: new Date('2026-12-01T00:00:00Z'), lang: 'en' }],
  );

  it('escapes text and dates items in RFC 822', () => {
    expect(feed).toContain('<description>History &amp; more</description>');
    expect(feed).toContain('<title>Siege &lt;1258&gt;</title>');
    expect(feed).toContain('<pubDate>Tue, 01 Dec 2026 00:00:00 GMT</pubDate>');
    expect(feed).toContain('<guid isPermaLink="true">https://x.example/articles/a/</guid>');
  });

  it('omits an empty description', () => {
    expect(feed.match(/<description>/g)).toHaveLength(1);
  });
});

describe('sitemapXml', () => {
  it('lists URLs with optional dates', () => {
    const map = sitemapXml([{ url: 'https://x.example/' }, { url: 'https://x.example/a?b&c', lastModified: new Date('2026-12-02T10:00:00Z') }]);
    expect(map).toContain('<url><loc>https://x.example/</loc></url>');
    expect(map).toContain('<url><loc>https://x.example/a?b&amp;c</loc><lastmod>2026-12-02</lastmod></url>');
  });
});
