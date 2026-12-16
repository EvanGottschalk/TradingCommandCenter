// Logging, inbound rate limits and the performance overlay (Plans/6 - Phase 8 Polish & Hardening).

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const LOGGING = {
  envVar: 'LOG_LEVEL', // Optional .env override of `defaultLevel`
  defaultLevel: 'info' as LogLevel,
  /** JSON lines in production, readable lines otherwise. */
  jsonInProduction: true,
  slowRouteMs: 2000, // API routes slower than this log at warn
} as const;

/** Per-client token buckets for API routes, by route class. */
export const RATE_LIMITS = {
  compute: { perMinute: 60, burst: 20 }, // forecast, risk, correlation
  read: { perMinute: 600, burst: 120 }, // everything else
  maxClients: 1000, // Buckets kept in memory (oldest dropped first)
} as const;
export type RateLimitClass = keyof Omit<typeof RATE_LIMITS, 'maxClients'>;

/** Server-side memo cache (apps/web/src/server/ttl-cache.ts). */
export const TTL_CACHE = {
  maxEntries: 500,
} as const;

/** Outbound provider requests (packages/data/src/host-gate.ts). */
export const OUTBOUND = {
  maxConcurrentPerHost: 4, // In-flight requests to one host per process; the rest queue
} as const;

/** Shared browser polling (apps/web/src/lib/poll.ts). */
export const POLLING = {
  maxBackoffMs: 5 * 60_000, // Error backoff doubles the period up to this
  keepMs: 5 * 60_000, // Data kept after the last subscriber leaves (instant workspace switches)
  offlineAfterFailures: 3, // Consecutive network failures before the connection banner shows
} as const;

export const PERF_OVERLAY = {
  queryParam: 'perf', // ?perf=1 opens the overlay on load
  sampleMs: 1000, // Overlay refresh / sample period
  windowMs: 60_000, // fps, long tasks and requests are reported over this rolling window
  historySamples: 1800, // Samples kept for window.__tccPerf (30 min at 1/s)
  longTaskMs: 50, // Browser long-task threshold (fixed by the spec; shown for reference)
  width: 260, // Overlay width (px)
} as const;

/** Phase 8 targets (Plans/6 §2); the overlay colors a reading red when it misses. */
export const PERF_TARGETS = {
  medianFps: 55,
  p95FrameMs: 33,
  longTasksPerMin: 6,
  heapMb: 350,
} as const;
