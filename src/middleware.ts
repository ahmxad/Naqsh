import { env } from 'cloudflare:workers';
import { defineMiddleware } from 'astro:middleware';
import { adminRoutes, isAdminPath } from './config/routes';
import { createDb } from './db/client';
import { markContentChanged } from './db/queries/admin/site';
import { addSecurityHeaders } from './server/security-headers';
import { requireAdmin } from './server/session';

/** Admin forms that change no content. */
const notContent: string[] = [adminRoutes.login(), adminRoutes.logout(), adminRoutes.rebuild()];

/** Session guard for /admin, origin check for every change, and security headers (CLAUDE.md §8). */
export const onRequest = defineMiddleware(async ({ url, request, isPrerendered }, next) => {
  const admin = isAdminPath(url.pathname);
  // Built pages are static files: their headers come from public/_headers.
  if (isPrerendered && !admin) return next();

  const path = url.pathname.replace(/\/?$/, '/');
  const respond = async () => {
    // Stricter than Astro's checkOrigin, which lets JSON and requests without an Origin through. Browsers always send one.
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.headers.get('origin') !== url.origin) {
      return new Response('Cross-site requests are not allowed.', { status: 403 });
    }
    if (admin && path !== adminRoutes.login()) {
      const denied = await requireAdmin(createDb(env.DB), request);
      if (denied) return denied;
    }
    return next();
  };

  // A copy: responses passed on from fetch (images in astro dev) have read-only headers.
  const answer = await respond();
  const response = new Response(answer.body, answer);
  // Admin forms redirect (303) only after a successful change, so the public site may now be behind.
  if (admin && request.method === 'POST' && response.status === 303 && !notContent.includes(path)) await markContentChanged(createDb(env.DB));
  addSecurityHeaders(response.headers);
  // Not no-store: that would also stop browsers from restoring a half-written form on Back.
  if (admin) response.headers.set('Cache-Control', 'private, no-cache');
  return response;
});
