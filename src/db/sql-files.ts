import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Drizzle's statement separator; the seed file uses it too. Node-only (tests and scripts). */
export const STATEMENT_BREAKPOINT = '--> statement-breakpoint';

export function splitStatements(sqlText: string): string[] {
  return sqlText
    .split(STATEMENT_BREAKPOINT)
    .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean);
}

/** Migration files in apply order (numeric prefix), as `cf d1 migrations apply` orders them. */
export function migrationFiles(dir = 'migrations'): string[] {
  return readdirSync(dir)
    .filter((f) => /^\d+_.*\.sql$/.test(f))
    .sort()
    .map((f) => join(dir, f));
}

export const readStatements = (file: string) => splitStatements(readFileSync(file, 'utf8'));
