import { describe, expect, it } from 'vitest';
import { RateLimiter } from './rate-limit-core';

function make(maxClients = 10) {
  let t = 0;
  const limiter = new RateLimiter(
    { compute: { perMinute: 60, burst: 3 }, read: { perMinute: 600, burst: 5 } },
    maxClients,
    () => t,
  );
  return { limiter, advance: (ms: number) => (t += ms) };
}

describe('RateLimiter', () => {
  it('allows a burst, then refuses with a retry delay', () => {
    const { limiter } = make();
    expect(limiter.take('a', 'compute')).toMatchObject({ ok: true, remaining: 2 });
    limiter.take('a', 'compute');
    limiter.take('a', 'compute');
    expect(limiter.take('a', 'compute')).toEqual({ ok: false, retryAfterSec: 1 });
  });

  it('refills over time, capped at the burst', () => {
    const { limiter, advance } = make();
    for (let i = 0; i < 3; i++) limiter.take('a', 'compute');
    advance(1000); // 60/min → 1 token per second
    expect(limiter.take('a', 'compute').ok).toBe(true);
    expect(limiter.take('a', 'compute').ok).toBe(false);
    advance(60_000);
    expect(limiter.take('a', 'compute')).toMatchObject({ ok: true, remaining: 2 });
  });

  it('keeps clients and route classes separate', () => {
    const { limiter } = make();
    for (let i = 0; i < 3; i++) limiter.take('a', 'compute');
    expect(limiter.take('b', 'compute').ok).toBe(true);
    expect(limiter.take('a', 'read').ok).toBe(true);
  });

  it('forgets the least recently used client beyond the cap', () => {
    const { limiter } = make(2);
    for (let i = 0; i < 3; i++) limiter.take('a', 'compute');
    limiter.take('b', 'compute');
    limiter.take('c', 'compute'); // evicts a's bucket
    expect(limiter.take('a', 'compute')).toMatchObject({ ok: true, remaining: 2 });
  });
});
