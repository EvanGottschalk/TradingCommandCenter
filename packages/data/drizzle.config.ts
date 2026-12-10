import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'drizzle-kit';
import { DATABASE } from '@tcc/config/database';

// Load the monorepo-root .env (this file lives in packages/data).
loadEnv({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

export default defineConfig({
  dialect: 'postgresql',
  schema: DATABASE.schemaFile,
  out: DATABASE.migrationsFolder,
  dbCredentials: {
    url: process.env.DATABASE_URL ?? '',
  },
  strict: true,
  verbose: true,
});
