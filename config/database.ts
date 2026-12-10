// Database connection settings used by packages/data/src/client.ts.
// Connection URLs themselves are secrets/env-specific and live in .env (DATABASE_URL, REDIS_URL).

export const DATABASE = {
  poolMax: 10, // Max Postgres connections per process
  idleTimeoutSec: 20, // Close idle connections after this many seconds
  connectTimeoutSec: 5, // Give up connecting after this many seconds
  migrationsFolder: './drizzle', // Drizzle migration output, relative to packages/data
  schemaFile: './src/schema.ts', // Drizzle schema, relative to packages/data
  candleHypertable: {
    timeColumn: 'ts', // Time column used to partition the 1m candle hypertable
  },
} as const;

export const REDIS = {
  connectTimeoutMs: 1500, // Fail fast when Redis isn't running
} as const;
