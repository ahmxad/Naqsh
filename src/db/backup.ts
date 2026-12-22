/**
 * Backup format: SQL that restores the data into a freshly migrated, empty database. `wrangler d1 export` can't be
 * used for that: it writes notes before the sources table they reference exists, and one article over 100 KB makes
 * a statement longer than D1 accepts. Node-only (scripts/d1-backup.ts and tests).
 */
import { getTableName, is } from 'drizzle-orm';
import { SQLiteTable } from 'drizzle-orm/sqlite-core';
import * as schema from './schema.ts';

export type Row = Record<string, string | number | null>;

/** Every table except sign-in state, so an old backup can't bring back a session. */
export const backupTables = Object.values(schema)
  .filter((value) => is(value, SQLiteTable))
  .map((table) => getTableName(table))
  .filter((name) => name !== 'sessions' && name !== 'login_attempts')
  // Node and Vite list a module's exports in different orders.
  .sort();

/** Longer text is appended in pieces. Eight text columns of this many 4-byte characters still fit in 100 KB. */
const PIECE = /[\s\S]{1,3000}/gu;

const literal = (value: Row[string]) => (typeof value === 'string' ? `'${value.replaceAll("'", "''")}'` : String(value));

export function restoreStatements(tables: Record<string, Row[]>): string[] {
  const statements = [
    // Rows may come before the ones they reference; foreign keys are checked at the end instead.
    'PRAGMA defer_foreign_keys = TRUE;',
    // The migrations add the built-in connection kinds, which the backup contains too.
    'DELETE FROM relation_types;',
  ];
  for (const [table, rows] of Object.entries(tables)) {
    for (const row of rows) {
      const appends: string[] = [];
      const values = Object.entries(row).map(([column, value]) => {
        if (typeof value !== 'string') return literal(value);
        const [first = '', ...rest] = value.match(PIECE) ?? [];
        if (rest.length > 0 && typeof row.id !== 'number') throw new Error(`${table}.${column}: long text in a table without an id`);
        for (const piece of rest) appends.push(`UPDATE ${table} SET ${column} = ${column} || ${literal(piece)} WHERE id = ${row.id};`);
        return literal(first);
      });
      statements.push(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${values.join(', ')});`, ...appends);
    }
  }
  return statements;
}
