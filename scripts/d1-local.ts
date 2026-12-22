/**
 * Local D1 tasks against .cloudflare/state — the same database `npm run dev` uses.
 *   migrate  apply pending migrations (cf d1 migrations apply --local)
 *   seed     load src/db/seed.sql in one batch (development data only)
 *   reset    delete the local database, then migrate and seed
 * Run with: node --experimental-strip-types scripts/d1-local.ts <task>
 * NAQSH_D1_STATE picks another state directory (verify/CI build from a throwaway seeded copy; see astro.config.mjs).
 */
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import config from '../cloudflare.config.ts';
import { readStatements } from '../src/db/sql-files.ts';

const { worker } = config({ isPreview: false, mode: undefined });
const binding = worker.env.DB;
if (!binding.id) throw new Error('cloudflare.config.ts: the DB binding needs an id');
const PERSIST = process.env.NAQSH_D1_STATE ?? '.cloudflare/state'; // where the Cloudflare Vite plugin (npm run dev) persists local resources
const STATE = `${PERSIST}/v3`;

/** Migrations go through `cf` so local and remote share the same d1_migrations bookkeeping. */
const migrate = () => execFileSync('npx', ['cf', 'd1', 'migrations', 'apply', binding.id!, '--local', '--persist-to', PERSIST], { stdio: 'inherit' });

/** `cf d1 query` has no local mode, so the seed opens the same persisted database through Miniflare. */
async function seed() {
  const mf = new Miniflare({
    resourcePersistencePath: STATE,
    workers: [
      {
        config: { name: worker.name, compatibilityDate: worker.compatibilityDate, env: { DB: binding } },
        legacy: { serviceWorkerScript: 'addEventListener("fetch", (e) => e.respondWith(new Response(null)))' },
      },
    ],
  });
  try {
    const db = await mf.getD1Database('DB');
    const statements = readStatements('src/db/seed.sql');
    await db.batch(statements.map((s) => db.prepare(s)));
    console.log(`Seeded ${statements.length} statements.`);
  } finally {
    await mf.dispose();
  }
}

const task = process.argv[2];
if (task === 'migrate') migrate();
else if (task === 'seed') await seed();
else if (task === 'reset') {
  rmSync(`${STATE}/d1`, { recursive: true, force: true });
  migrate();
  await seed();
} else {
  console.error('Usage: d1-local.ts migrate | seed | reset');
  process.exit(1);
}
