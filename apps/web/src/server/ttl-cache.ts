import 'server-only';

// Short-lived memo for expensive API results (risk reports, correlation matrices): concurrent
// requests for the same key share one computation, and results are reused for `ttlMs`.
// Kept on globalThis so dev hot reloads reuse it. Failed computations are not cached.

interface Entry {
  at: number;
  value: Promise<unknown>;
}

const g = globalThis as unknown as { __tccTtlCache?: Map<string, Entry> };
const store = () => (g.__tccTtlCache ??= new Map());

export function cached<T>(key: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
  const map = store();
  const now = Date.now();
  const hit = map.get(key);
  if (hit && now - hit.at < ttlMs) return hit.value as Promise<T>;
  for (const [k, e] of map) if (now - e.at >= ttlMs) map.delete(k); // Drop expired entries
  const value = compute().catch((err: unknown) => {
    map.delete(key);
    throw err;
  });
  map.set(key, { at: now, value });
  return value;
}
