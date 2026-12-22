import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { adminRoutes } from '../../config/routes';
import { createDb } from '../../db/client';
import { deleteAllSessions, deleteSession } from '../../db/queries/auth';
import { clearSessionCookie, requireAdmin, sessionHash } from '../../server/session';

export const prerender = false;

/** POST from the header: ends this session, or every session with `everywhere`. */
export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  const db = createDb(env.DB);
  const denied = await requireAdmin(db, request);
  if (denied) return denied;
  const everywhere = (await request.formData()).has('everywhere');
  await (everywhere ? deleteAllSessions(db) : deleteSession(db, (await sessionHash(request))!));
  clearSessionCookie(cookies);
  return redirect(adminRoutes.login(), 303);
};
