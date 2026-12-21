import { defineMiddleware } from 'astro:middleware';
import { isAdminPath } from './config/routes';

// shortcut: the dashboard exists only under `astro dev` until Phase 7 adds login and sessions;
// a production build answers every admin path with 404. Phase 7 replaces this with the session guard.
export const onRequest = defineMiddleware(({ url }, next) => {
  if (isAdminPath(url.pathname) && !import.meta.env.DEV) return new Response('Not found', { status: 404 });
  return next();
});
