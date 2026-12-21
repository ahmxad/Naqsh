import { defineConfig } from 'drizzle-kit';

// Generates SQL migrations from src/db/schema.ts. They are applied with `cf d1 migrations apply`
// (local and remote) and by the integration-test helper — the same files everywhere.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './migrations',
});
