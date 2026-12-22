/** Server-side check of a Cloudflare Turnstile token. Fails closed: no secret, no answer or a bad token all throw. */
import { DomainError } from '../domain/errors';

export async function verifyTurnstile(secret: string | undefined, token: string, fetchFn: typeof fetch = fetch): Promise<void> {
  if (!secret) throw new DomainError('not_configured', 'TURNSTILE_SECRET_KEY is not set (see README).');
  const response = await fetchFn('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret, response: token }),
  }).catch((error: unknown) => {
    console.error('[turnstile] siteverify unreachable', error);
    return null;
  });
  const result = response?.ok ? ((await response.json()) as { success?: boolean }) : null;
  if (result?.success !== true) throw new DomainError('verification_failed', 'The check that you are human failed. Please try again.');
}
