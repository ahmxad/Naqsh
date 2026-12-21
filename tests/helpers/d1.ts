import { Miniflare } from 'miniflare';
import { migrationFiles, readStatements } from '../../src/db/sql-files';
import { createDb } from '../../src/db/client';

export type TestD1 = Awaited<ReturnType<Miniflare['getD1Database']>>;

/** A fresh, in-memory local D1 database on the real workerd runtime. Nothing touches Cloudflare. */
export async function createTestD1() {
  const mf = new Miniflare({
    workers: [
      {
        config: { name: 'test', compatibilityDate: '2026-12-16', env: { DB: { type: 'd1', name: 'test-db' } } },
        // Miniflare needs some worker code; the tests only use the D1 binding.
        legacy: { serviceWorkerScript: 'addEventListener("fetch", (e) => e.respondWith(new Response(null, { status: 404 })))' },
      },
    ],
  });
  const db = await mf.getD1Database('DB');
  return { db, dispose: () => mf.dispose() };
}

/** Run each file's statements in order, one batch (transaction) per file, like the migration runner. */
export async function applySqlFiles(d1: TestD1, files: readonly string[]) {
  for (const file of files) await d1.batch(readStatements(file).map((s) => d1.prepare(s)));
}

/** Fresh D1 with every migration applied, plus a typed Drizzle client over it. */
export async function createMigratedDb({ seed = false } = {}) {
  const { db: d1, dispose } = await createTestD1();
  await applySqlFiles(d1, [...migrationFiles(), ...(seed ? [SEED_FILE] : [])]);
  return { d1, db: createDb(d1 as never), dispose };
}

export const SEED_FILE = 'src/db/seed.sql';
