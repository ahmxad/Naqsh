import { env } from 'cloudflare:workers';
import { defineMiddleware } from 'astro:middleware';
import { adminRoutes, isAdminPath } from './config/routes';
import { createDb } from './db/client';
import { markContentChanged } from './db/queries/admin/site';

// shortcut: the dashboard exists only under `astro dev` until Phase 7 adds login and sessions;
// a production build answers every admin path with 404. Phase 7 replaces this with the session guard.
export const onRequest = defineMiddleware(async ({ url, request }, next) => {
  if (!isAdminPath(url.pathname)) return next();
  if (!import.meta.env.DEV) return new Response('Not found', { status: 404 });
  const response = await next();
  // Admin forms redirect (303) only after a successful change, so the public site may now be behind.
  if (request.method === 'POST' && response.status === 303 && url.pathname !== adminRoutes.rebuild()) await markContentChanged(createDb(env.DB));
  return response;
});
