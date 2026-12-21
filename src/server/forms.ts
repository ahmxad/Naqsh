/**
 * Admin form handling: every POST names an `intent`, its fields are validated with that intent's Zod schema,
 * and success redirects (303, post/redirect/get) with a notice. Admin pages are plain HTML forms, so they work
 * without JavaScript. Astro's checkOrigin (on by default) rejects cross-site form posts.
 */
import { z } from 'zod';
import { DomainError } from '../domain/errors';

export interface Action {
  schema: z.ZodType;
  /** Shown after the redirect, e.g. "Post saved." */
  notice: string;
  /** Returns the path to redirect to; defaults to the current page. */
  run: (data: never) => Promise<string | void>;
}

export const action = <S extends z.ZodType>(schema: S, notice: string, run: (data: z.output<S>) => Promise<string | void>): Action => ({
  schema,
  notice,
  run: run as Action['run'],
});

/** A failed submission: the message to show and the submitted values, so the form can be refilled. */
export interface FormError {
  error: string;
  values: Record<string, unknown>;
}

export const NOTICE_PARAM = 'notice';

/** Form fields as an object; repeated names (checkbox groups) become arrays. */
export function formValues(form: FormData): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const [key, value] of form) {
    const prev = values[key];
    values[key] = prev === undefined ? value : [...(Array.isArray(prev) ? prev : [prev]), value];
  }
  return values;
}

function describe(error: z.ZodError): string {
  return error.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join(' · ');
}

/**
 * Handle a POST to an admin page. Returns null for other methods, a redirect Response on success,
 * or a FormError for invalid input and DomainErrors (anything else is a bug and is rethrown).
 */
export async function handlePost(request: Request, url: URL, actions: Record<string, Action>): Promise<Response | FormError | null> {
  if (request.method !== 'POST') return null;
  const values = formValues(await request.formData());
  const chosen = Object.hasOwn(actions, String(values.intent)) ? actions[String(values.intent)] : undefined;
  if (!chosen) return { error: 'Unknown form action.', values };
  const parsed = chosen.schema.safeParse(values);
  if (!parsed.success) return { error: describe(parsed.error), values };
  try {
    const to = new URL((await chosen.run(parsed.data as never)) ?? url.pathname, url);
    to.searchParams.set(NOTICE_PARAM, chosen.notice);
    return new Response(null, { status: 303, headers: { Location: to.pathname + to.search } });
  } catch (error) {
    if (error instanceof DomainError) return { error: error.message, values };
    throw error;
  }
}

// ── Field schemas shared by admin forms ─────────────────────────

/** A database id from a form field. */
export const id = z.coerce.number().int().positive();

/** Optional text: trimmed, and empty becomes null. */
export const optionalText = z
  .string()
  .trim()
  .transform((v) => v || null);

export const requiredText = z.string().trim().min(1, 'is required');

/** Checkbox group of ids: absent means none. */
export const idList = z.preprocess((v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]), z.array(id));

/** <input type="checkbox">: present means true. */
export const checkbox = z.preprocess((v) => v !== undefined, z.boolean());
