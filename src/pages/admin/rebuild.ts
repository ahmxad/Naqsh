import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { adminRoutes, isAdminPath } from '../../config/routes';
import { createDb } from '../../db/client';
import { DomainError } from '../../domain/errors';
import { NOTICE_PARAM } from '../../server/forms';
import { requestRebuild } from '../../server/rebuild';
import { requireAdmin } from '../../server/session';

export const prerender = false;

/** POST from the header's "Rebuild site" button; redirects back to the page it came from with the outcome. */
export const POST: APIRoute = async ({ request, url }) => {
  const db = createDb(env.DB);
  const denied = await requireAdmin(db, request);
  if (denied) return denied;
  const form = await request.formData();
  const back = z.string().refine(isAdminPath).catch(adminRoutes.overview()).parse(form.get('back'));
  let notice: string;
  try {
    notice = await requestRebuild(db, env.DEPLOY_HOOK_URL);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    notice = error.message;
  }
  const to = new URL(back, url);
  to.searchParams.set(NOTICE_PARAM, notice);
  return new Response(null, { status: 303, headers: { Location: to.pathname + to.search } });
};
