// Backup → restore into a fresh database → identical content (PLAN.md → Phase 8), through the real script and wrangler.
import { afterAll, beforeAll, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMigratedDb, type TestD1 } from '../helpers/d1';
import { backupTables, restoreStatements, type Row } from '../../src/db/backup';

let d1: TestD1;
let dispose: () => Promise<void>;
let dir: string;
beforeAll(async () => {
  ({ d1, dispose } = await createMigratedDb({ seed: true }));
  dir = mkdtempSync(join(tmpdir(), 'naqsh-backup-test-'));
});
afterAll(async () => {
  rmSync(dir, { recursive: true });
  await dispose();
});

const npm = (...args: string[]) => execFileSync('npm', ['run', '-s', ...args], { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, NAQSH_D1_STATE: join(dir, 'state') } });

it('restores every table exactly, including an article longer than D1 accepts in one statement', { timeout: 90_000 }, async () => {
  const hostile = `It's; "quoted"\n---\n-- not a comment;\r\n--> statement-breakpoint\n\\n مقدمة 🕌 `;
  const body = hostile.repeat(4000);
  expect(Buffer.byteLength(body)).toBeGreaterThan(300_000);
  await d1.prepare('update posts set body = ? where id = 1').bind(body).run();
  // A parent with a higher id than its child: rows arrive before the ones they reference.
  await d1.prepare('update categories set parent_id = 8 where id = 6').run();
  await d1.prepare("insert into likes values (1, 'v', 'i', 1)").run();
  await d1.prepare("insert into sessions values ('hash', 1, 1)").run();

  const tables: Record<string, Row[]> = {};
  for (const table of backupTables) tables[table] = (await d1.prepare(`select * from ${table} order by rowid`).all<Row>()).results;
  const statements = restoreStatements(tables);
  for (const statement of statements) expect(Buffer.byteLength(statement)).toBeLessThan(100_000);
  const original = `${statements.join('\n')}\n`;
  expect(original).not.toContain('sessions');
  writeFileSync(join(dir, 'original.sql'), original);

  npm('db:migrate:local');
  npm('db:restore', join(dir, 'original.sql'));
  npm('db:backup', join(dir, 'copy.sql'));
  // Compared as a boolean: a diff of two 300 KB strings is unreadable.
  expect(readFileSync(join(dir, 'copy.sql'), 'utf8') === original).toBe(true);

  // A database that already has content is refused and left as it was.
  expect(() => npm('db:restore', join(dir, 'original.sql'))).toThrow();
  npm('db:backup', join(dir, 'after.sql'));
  expect(readFileSync(join(dir, 'after.sql'), 'utf8') === original).toBe(true);
});
