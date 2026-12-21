import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { site } from '../config/site.config';
import { absoluteUrl, routes } from '../config/routes';
import { createDb } from '../db/client';
import { listPublishedPosts } from '../db/queries/public';
import { rssXml } from '../domain/feeds';

const FEED_SIZE = 20;

export const GET: APIRoute = async () => {
  const posts = await listPublishedPosts(createDb(env.DB), { limit: FEED_SIZE });
  const body = rssXml(
    { title: site.name, url: absoluteUrl(routes.home(), site.url), description: site.description, lang: site.lang, selfUrl: absoluteUrl(routes.rss(), site.url) },
    posts.map((p) => ({ title: p.title, url: absoluteUrl(routes.article(p.slug), site.url), description: p.excerpt, published: p.publishedAt!, lang: p.lang })),
  );
  return new Response(body, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
