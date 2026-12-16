import 'server-only';

// Short-lived memo for expensive API results (risk reports, correlation matrices, forecasts, the
// calendar). Each entry keeps its own TTL; see ttl-cache-core.ts. Kept on globalThis so dev hot
// reloads reuse it.
import { TTL_CACHE } from '@tcc/config/observability';
import { TtlCache } from './ttl-cache-core';

// (v2: the pre-Phase 8 cache under `__tccTtlCache` was a plain Map; a hot reload must not reuse it.)
const g = globalThis as unknown as { __tccTtlCacheV2?: TtlCache };
const store = () => (g.__tccTtlCacheV2 ??= new TtlCache(TTL_CACHE.maxEntries));

export function cached<T>(key: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
  return store().get(key, ttlMs, compute);
}
