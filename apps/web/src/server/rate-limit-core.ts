// Token buckets per (client, route class) (Plans/6 §3.4). Each bucket holds up to `burst` tokens
// and refills at `perMinute`; a request takes one token or is refused with a retry delay.
// Free of `server-only` so it can be unit-tested.

export interface BucketSpec {
  perMinute: number;
  burst: number;
}

export type TakeResult = { ok: true; remaining: number } | { ok: false; retryAfterSec: number };

interface Bucket {
  tokens: number;
  at: number;
}

export class RateLimiter<C extends string> {
  /** Insertion order = least recently used first (re-inserted on use). */
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly specs: Record<C, BucketSpec>,
    private readonly maxClients: number,
    private readonly now: () => number = Date.now,
  ) {}

  take(client: string, cls: C): TakeResult {
    const spec = this.specs[cls];
    const key = `${cls}|${client}`;
    const now = this.now();
    const ratePerMs = spec.perMinute / 60_000;
    const b = this.buckets.get(key) ?? { tokens: spec.burst, at: now };
    b.tokens = Math.min(spec.burst, b.tokens + (now - b.at) * ratePerMs);
    b.at = now;
    this.buckets.delete(key);
    this.buckets.set(key, b);
    if (this.buckets.size > this.maxClients) {
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) this.buckets.delete(oldest);
    }
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return { ok: true, remaining: Math.floor(b.tokens) };
    }
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((1 - b.tokens) / ratePerMs / 1000)) };
  }
}
