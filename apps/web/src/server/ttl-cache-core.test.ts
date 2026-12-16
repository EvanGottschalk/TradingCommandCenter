import { describe, expect, it } from 'vitest';
import { TtlCache } from './ttl-cache-core';

function clock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

const counter = () => {
  let n = 0;
  return { compute: async () => ++n, calls: () => n };
};

describe('TtlCache', () => {
  it('reuses a value within its TTL and recomputes after', async () => {
    const c = clock();
    const cache = new TtlCache(10, c.now);
    const f = counter();
    expect(await cache.get('a', 1000, f.compute)).toBe(1);
    c.advance(999);
    expect(await cache.get('a', 1000, f.compute)).toBe(1);
    c.advance(1);
    expect(await cache.get('a', 1000, f.compute)).toBe(2);
  });

  it('keeps each entry on its own TTL (short-TTL calls do not evict long-TTL entries)', async () => {
    const c = clock();
    const cache = new TtlCache(10, c.now);
    const long = counter();
    const short = counter();
    await cache.get('calendar', 30 * 60_000, long.compute);
    c.advance(5 * 60_000);
    await cache.get('risk', 60_000, short.compute); // used to evict 'calendar' (older than 60s)
    expect(await cache.get('calendar', 30 * 60_000, long.compute)).toBe(1);
    expect(long.calls()).toBe(1);
  });

  it('shares one pending computation between concurrent callers', async () => {
    const cache = new TtlCache(10);
    let resolve!: (v: number) => void;
    let calls = 0;
    const compute = () => {
      calls++;
      return new Promise<number>((r) => (resolve = r));
    };
    const a = cache.get('k', 1000, compute);
    const b = cache.get('k', 1000, compute);
    resolve(7);
    expect(await a).toBe(7);
    expect(await b).toBe(7);
    expect(calls).toBe(1);
  });

  it('does not cache failures', async () => {
    const cache = new TtlCache(10);
    let n = 0;
    const flaky = async () => {
      n++;
      if (n === 1) throw new Error('boom');
      return n;
    };
    await expect(cache.get('k', 1000, flaky)).rejects.toThrow('boom');
    expect(await cache.get('k', 1000, flaky)).toBe(2);
  });

  it('caps the size by evicting the least recently used settled entries', async () => {
    const c = clock();
    const cache = new TtlCache(2, c.now);
    await cache.get('a', 1000, async () => 'a');
    await cache.get('b', 1000, async () => 'b');
    await cache.get('a', 1000, async () => 'a2'); // touch a → b is now least recent
    await cache.get('c', 1000, async () => 'c');
    expect(cache.size).toBe(2);
    expect(await cache.get('a', 1000, async () => 'a3')).toBe('a');
    expect(await cache.get('b', 1000, async () => 'b2')).toBe('b2');
  });

  it('never evicts a pending computation', async () => {
    const cache = new TtlCache(1);
    let resolve!: (v: string) => void;
    const slow = cache.get('slow', 1000, () => new Promise<string>((r) => (resolve = r)));
    await cache.get('fast', 1000, async () => 'fast');
    expect(cache.size).toBe(2); // over the cap rather than dropping the pending one
    let again = 0;
    const joined = cache.get('slow', 1000, async () => {
      again++;
      return 'dup';
    });
    resolve('done');
    expect(await slow).toBe('done');
    expect(await joined).toBe('done');
    expect(again).toBe(0);
  });
});
