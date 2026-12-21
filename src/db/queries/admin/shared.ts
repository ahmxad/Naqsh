/** Helpers shared by the admin query modules. */
import { DomainError, type DomainErrorCode } from '../../../domain/errors';
import { isValidSlug } from '../../../domain/slug';

export function assertSlug(slug: string) {
  if (!isValidSlug(slug)) throw new DomainError('invalid_slug', `"${slug}" is not a valid slug (lowercase letters, numbers and single hyphens).`);
}

export type ConstraintRule = [constraint: 'FOREIGN KEY' | 'UNIQUE', code: DomainErrorCode, message: string];

/** Turn constraint violations into domain errors the admin UI can explain. */
export async function onConstraint<T>(run: () => Promise<T>, ...rules: ConstraintRule[]): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const text = String((error as Error)?.cause ?? error);
    const rule = rules.find(([constraint]) => text.includes(`${constraint} constraint failed`));
    if (rule) throw new DomainError(rule[1], rule[2]);
    throw error;
  }
}
