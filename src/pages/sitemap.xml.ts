import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { site } from '../config/site.config';
import { absoluteUrl, routes } from '../config/routes';
import { createDb } from '../db/client';
import { listCategories, listPublishedPosts } from '../db/queries/public';
import { breadcrumb } from '../domain/category-tree';
import { sitemapXml } from '../domain/feeds';

export const GET: APIRoute = async () => {
  const db = createDb(env.DB);
  const [posts, categories] = await Promise.all([listPublishedPosts(db), listCategories(db)]);
  const paths = [
    { url: routes.home() },
    { url: routes.articles() },
    { url: routes.categories() },
    { url: routes.connections() },
    { url: routes.credits() },
    ...posts.map((p) => ({ url: routes.article(p.slug), lastModified: p.updatedAt })),
    ...categories.map((c) => ({ url: routes.category(breadcrumb(categories, c.id).map((t) => t.slug)) })),
  ];
  const body = sitemapXml(paths.map((p) => ({ ...p, url: absoluteUrl(p.url, site.url) })));
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
