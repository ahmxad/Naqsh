import { Miniflare } from 'miniflare';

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
