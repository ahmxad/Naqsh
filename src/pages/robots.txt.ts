import type { APIRoute } from 'astro';
import { site } from '../config/site.config';
import { absoluteUrl, routes } from '../config/routes';

export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${absoluteUrl(routes.sitemap(), site.url)}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
