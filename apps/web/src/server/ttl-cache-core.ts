// Memo cache with a TTL per entry and an LRU size cap (Plans/6 §3.4). Concurrent requests for a
// key share one computation; failed computations are not cached; a computation still running is
// never evicted (its waiters would otherwise start a duplicate).
// Kept free of `server-only` so it can be unit-tested; server code uses ./ttl-cache.

interface Entry {
  at: number;
  ttlMs: number;
  pending: boolean;
  value: Promise<unknown>;
}

export class TtlCache {
  /** Insertion order doubles as recency order: a hit is re-inserted at the end. */
  private readonly map = new Map<string, Entry>();

  constructor(
    private readonly maxEntries: number,
    private readonly now: () => number = Date.now,
  ) {}

  get size(): number {
    return this.map.size;
  }

  get<T>(key: string, ttlMs: number, compute: () => Promise<T>): Promise<T> {
    const now = this.now();
    const hit = this.map.get(key);
    if (hit && (hit.pending || now - hit.at < hit.ttlMs)) {
      this.map.delete(key); // refresh recency
      this.map.set(key, hit);
      return hit.value as Promise<T>;
    }
    if (hit) this.map.delete(key);

    const entry: Entry = { at: now, ttlMs, pending: true, value: Promise.resolve() };
    entry.value = compute().then(
      (v) => {
        entry.pending = false;
        entry.at = this.now(); // the TTL runs from when the value is ready
        return v;
      },
      (err: unknown) => {
        if (this.map.get(key) === entry) this.map.delete(key);
        throw err;
      },
    );
    this.map.set(key, entry);
    this.evict(now);
    return entry.value as Promise<T>;
  }

  /** Drop expired entries, then the least recently used settled ones while over the cap. */
  private evict(now: number): void {
    for (const [k, e] of this.map) if (!e.pending && now - e.at >= e.ttlMs) this.map.delete(k);
    if (this.map.size <= this.maxEntries) return;
    for (const [k, e] of this.map) {
      if (this.map.size <= this.maxEntries) break;
      if (!e.pending) this.map.delete(k);
    }
  }
}
