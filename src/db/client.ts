import { drizzle } from 'drizzle-orm/d1';
import * as schema from './schema';

/** Typed Drizzle client over a D1 binding (env.DB in Workers, Miniflare in tests). */
export function createDb(d1: Parameters<typeof drizzle>[0]) {
  return drizzle(d1, { schema });
}

export type Db = ReturnType<typeof createDb>;
