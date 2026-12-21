/** RSS 2.0 and sitemap XML from plain data. URLs must already be absolute. */
import { escapeHtml as xml } from './markdown';

export interface FeedItem {
  title: string;
  url: string;
  description: string | null;
  published: Date;
  lang: string;
}

export function rssXml(channel: { title: string; url: string; description: string; lang: string; selfUrl: string }, items: readonly FeedItem[]) {
  const entries = items.map(
    (item) => `    <item>
      <title>${xml(item.title)}</title>
      <link>${xml(item.url)}</link>
      <guid isPermaLink="true">${xml(item.url)}</guid>
      <pubDate>${item.published.toUTCString()}</pubDate>${item.description ? `\n      <description>${xml(item.description)}</description>` : ''}
    </item>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(channel.title)}</title>
    <link>${xml(channel.url)}</link>
    <description>${xml(channel.description)}</description>
    <language>${xml(channel.lang)}</language>
    <atom:link href="${xml(channel.selfUrl)}" rel="self" type="application/rss+xml"/>
${entries.join('\n')}
  </channel>
</rss>
`;
}

export function sitemapXml(entries: readonly { url: string; lastModified?: Date }[]) {
  const urls = entries.map(
    (e) => `  <url><loc>${xml(e.url)}</loc>${e.lastModified ? `<lastmod>${e.lastModified.toISOString().slice(0, 10)}</lastmod>` : ''}</url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`;
}
