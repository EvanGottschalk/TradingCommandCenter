import { Redis } from 'ioredis';
import { HEALTH, type HealthStatus } from '@tcc/config/health';
import { REDIS } from '@tcc/config/database';
import { createDb } from '@tcc/data';

export type DependencyStatus = Exclude<HealthStatus, typeof HEALTH.status.degraded>;

export interface DependencyCheck {
  status: DependencyStatus;
  latencyMs?: number;
  error?: string;
}

export interface HealthReport {
  service: string;
  status: HealthStatus;
  time: string;
  dependencies: Record<string, DependencyCheck>;
  /** Live market data feeds: venue → connected. */
  feeds?: Record<string, boolean>;
  /** Score service: timeframe → last run (computedAt, durationMs, assets, unavailable). */
  scores?: Record<string, unknown>;
  /** Surge watch: bellwether → latest z-score and whether a surge is active. */
  surge?: Record<string, unknown>;
  /** Forecast journal resolver: last run and entries resolved since start (null without a DB). */
  forecastJournal?: { lastRun: number | null; resolved: number } | null;
  /** Scheduled calibration report (Plans/7 §6). */
  calibration?: {
    running: boolean;
    lastStart: number | null;
    lastExit: { at: number; code: number | null; ms: number } | null;
  } | null;
  /** Process memory in MB (Phase 8 perf probe). */
  memory?: ProcessMemory;
}

export interface ProcessMemory {
  rssMb: number;
  heapUsedMb: number;
}

const MB = 1048576;
export function processMemory(): ProcessMemory {
  const m = process.memoryUsage();
  return { rssMb: Math.round(m.rss / MB), heapUsedMb: Math.round(m.heapUsed / MB) };
}

/** Overall status: ok only if every dependency is ok; down if any check failed; otherwise degraded. */
export function summarizeHealth(checks: Record<string, DependencyCheck>): HealthStatus {
  const statuses = Object.values(checks).map((c) => c.status);
  if (statuses.some((s) => s === HEALTH.status.down)) return HEALTH.status.down;
  if (statuses.every((s) => s === HEALTH.status.ok)) return HEALTH.status.ok;
  return HEALTH.status.degraded;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

async function timed(check: () => Promise<unknown>): Promise<DependencyCheck> {
  const started = performance.now();
  try {
    await withTimeout(check(), HEALTH.checkTimeoutMs);
    return { status: HEALTH.status.ok, latencyMs: Math.round(performance.now() - started) };
  } catch (err) {
    return { status: HEALTH.status.down, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function checkDatabase(url: string | undefined): Promise<DependencyCheck> {
  if (!url) return { status: HEALTH.status.notConfigured };
  const handle = createDb(url);
  try {
    return await timed(() => handle.sql`select 1`);
  } finally {
    void handle.close().catch(() => {});
  }
}

export async function checkRedis(url: string | undefined): Promise<DependencyCheck> {
  if (!url) return { status: HEALTH.status.notConfigured };
  const client = new Redis(url, {
    lazyConnect: true,
    connectTimeout: REDIS.connectTimeoutMs,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
    enableOfflineQueue: false,
  });
  client.on('error', () => {}); // errors are reported through the check result
  try {
    return await timed(async () => {
      await client.connect();
      await client.ping();
    });
  } finally {
    client.disconnect();
  }
}
