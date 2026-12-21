/**
 * "Rebuild site" (ADR-004): POST to the Workers Builds deploy hook; the build prerenders the public pages
 * from D1. The hook URL is a credential, so it lives in the DEPLOY_HOOK_URL secret (created in Phase 9).
 */
import type { Db } from '../db/client';
import { markRebuildRequested } from '../db/queries/admin/site';
import { DomainError } from '../domain/errors';

/** Trigger a rebuild and record when. Returns the notice to show. */
export async function requestRebuild(db: Db, hookUrl: string | undefined, fetchFn: typeof fetch = fetch): Promise<string> {
  if (!hookUrl) throw new DomainError('rebuild_unavailable', 'No deploy hook is configured yet (set DEPLOY_HOOK_URL; Phase 9). Locally, run npm run build.');
  const response = await fetchFn(hookUrl, { method: 'POST' });
  if (!response.ok) throw new DomainError('rebuild_unavailable', `The deploy hook refused the request (${response.status}). Try again in a minute.`);
  await markRebuildRequested(db);
  return 'Rebuild started. The public site updates when the build finishes (usually a few minutes).';
}
