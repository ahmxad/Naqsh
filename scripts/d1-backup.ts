/**
 * Back up and restore the content database (docs/operations.md).
 *   backup [file]    write the data to backups/<name>.sql (git-ignored: it contains drafts, and this repo is public)
 *   restore <file>   load a backup into a migrated, empty database; on a database with content it fails
 * Works on the local database (NAQSH_D1_STATE picks another one), or on production with --remote.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import config from '../cloudflare.config.ts';
import { backupTables, restoreStatements } from '../src/db/backup.ts';

const args = process.argv.slice(2);
const remote = args.includes('--remote');
const [task, file] = args.filter((arg) => arg !== '--remote');

/** Run SQL through wrangler, which (unlike `cf d1`) works on local and remote databases alike. Returns its output. */
function execute(...sql: string[]): string {
  const { worker } = config({ isPreview: false, mode: undefined });
  const { name, id } = worker.env.DB;
  // Wrangler doesn't read cloudflare.config.ts, so it gets the same binding in its own format.
  const dir = mkdtempSync(join(tmpdir(), 'naqsh-d1-'));
  try {
    const wranglerConfig = join(dir, 'wrangler.json');
    writeFileSync(wranglerConfig, JSON.stringify({ name: worker.name, compatibility_date: worker.compatibilityDate, d1_databases: [{ binding: 'DB', database_name: name, database_id: id }] }));
    const target = remote ? ['--remote'] : ['--local', '--persist-to', resolve(process.env.NAQSH_D1_STATE ?? '.cloudflare/state')];
    return execFileSync('npx', ['wrangler', 'd1', 'execute', name!, ...target, '--config', wranglerConfig, '--yes', '--json', ...sql], {
      encoding: 'utf8',
      maxBuffer: 1024 ** 3,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  } finally {
    rmSync(dir, { recursive: true });
  }
}

if (task === 'backup') {
  // One command, so every table is read together. shortcut: D1 returns at most 50 MB per query; page through posts before then.
  const answers: { results: Record<string, never>[] }[] = JSON.parse(
    execute('--command', backupTables.map((table) => `SELECT * FROM ${table} ORDER BY rowid`).join('; ')),
  );
  if (answers.length !== backupTables.length) throw new Error(`Expected ${backupTables.length} tables, got ${answers.length}`);
  const tables = Object.fromEntries(backupTables.map((table, i) => [table, answers[i].results]));
  const path = file ?? `backups/naqsh-${remote ? 'remote' : 'local'}-${new Date().toISOString().replaceAll(':', '-')}.sql`;
  mkdirSync(dirname(path), { recursive: true });
  // wx: never overwrite an earlier backup.
  writeFileSync(path, `${restoreStatements(tables).join('\n')}\n`, { flag: 'wx' });
  console.log(`${path}: ${backupTables.map((table) => `${tables[table].length} ${table}`).join(', ')}`);
} else if (task === 'restore' && file) {
  execute('--file', resolve(file)); // not JSON on --remote: upload progress comes first
  console.log(`Restored ${file}`);
} else {
  console.error('Usage: d1-backup.ts backup [file] | restore <file> [--remote]');
  process.exit(1);
}
