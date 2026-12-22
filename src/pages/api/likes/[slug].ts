import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { createDb } from '../../../db/client';
import { DomainError, type DomainErrorCode } from '../../../domain/errors';
import { likeCount, likePost, likeSchema } from '../../../server/likes';

export const prerender = false;

const STATUS: Partial<Record<DomainErrorCode, number>> = { not_found: 404, verification_failed: 403, rate_limited: 429, not_configured: 503 };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

async function respond(count: () => Promise<number>) {
  try {
    return json({ count: await count() });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    if (error.code === 'not_configured') console.error(`[likes] ${error.message}`);
    return json({ error: error.message }, STATUS[error.code] ?? 400);
  }
}

export const GET: APIRoute = ({ params }) => respond(() => likeCount(createDb(env.DB), params.slug!));

/** Public by design: the only mutation without an admin session. The middleware checks the origin. */
export const POST: APIRoute = async ({ params, request }) => {
  const input = likeSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return json({ error: 'Invalid request.' }, 400);
  return respond(() => likePost(createDb(env.DB), env, request, params.slug!, input.data.token));
};
