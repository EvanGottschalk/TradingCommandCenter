// Local development ports. Project rule: everything run locally for testing uses 18000–18099.
// These are starting points: when one is taken, the next free port (+DEV_PORT_STEP) is used.
// Can be overridden at runtime with env vars (PORT for the web app, WORKER_PORT for the worker).
// Postgres and Redis host ports are also mirrored in docker-compose.yml via TCC_POSTGRES_PORT / TCC_REDIS_PORT.

export const DEV_PORTS = {
  web: 18000, // Next.js web app (apps/web/scripts/next.ts)
  worker: 18001, // Worker health/admin HTTP API (apps/worker/src/index.ts)
  postgres: 18032, // Postgres + TimescaleDB, host-mapped (docker-compose.yml)
  redis: 18079, // Redis, host-mapped (docker-compose.yml)
} as const;

// Allowed local port range for testing (project rule #3).
export const DEV_PORT_RANGE = { min: 18000, max: 18099 } as const;

// If a port is taken, add this and try again (18000 → 18010 → 18020 …), staying inside DEV_PORT_RANGE.
// Applied automatically by apps/web/scripts/next.ts and apps/worker/src/index.ts via @tcc/node-utils.
export const DEV_PORT_STEP = 10;
