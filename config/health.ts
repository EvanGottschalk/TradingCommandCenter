// Health-check endpoints and status values used by the web app (apps/web/src/app/api/health/route.ts)
// and the worker (apps/worker/src/index.ts, apps/worker/src/health.ts).

export const HEALTH = {
  workerPath: '/health', // Worker HTTP path for its health report
  status: {
    ok: 'ok', // Everything required is reachable
    degraded: 'degraded', // Service is up but an optional dependency is unreachable/unconfigured
    down: 'down', // A dependency check failed
    notConfigured: 'not_configured', // Dependency has no connection URL set in .env
  },
  services: {
    web: 'web',
    worker: 'worker',
  },
  checkTimeoutMs: 1500, // Max time a single dependency check (DB/Redis) may take
} as const;

export type HealthStatus = (typeof HEALTH.status)[keyof typeof HEALTH.status];
