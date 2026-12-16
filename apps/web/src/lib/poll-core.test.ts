import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PollHub, type FetchOutcome } from './poll-core';

type Reply = FetchOutcome<unknown> | 'throw';

function setup(opts = { maxBackoffMs: 80_000, keepMs: 30_000 }) {
  let visible = true;
  const replies: Reply[] = [];
  const calls: string[] = [];
  const fetch = async <T>(url: string): Promise<FetchOutcome<T>> => {
    calls.push(url);
    const r = replies.shift() ?? { ok: true, data: calls.length };
    if (r === 'throw') throw new Error('net');
    return r as FetchOutcome<T>;
  };
  const hub = new PollHub(
    {
      fetch,
      now: () => Date.now(),
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      isVisible: () => visible,
    },
    opts,
  );
  return {
    hub,
    calls,
    replies,
    setVisible: (v: boolean) => {
      visible = v;
      hub.visibilityChanged();
    },
  };
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const fail = (network = false): Reply => ({
  ok: false,
  code: network ? 'network' : 'provider',
  equitiesUnavailable: false,
  network,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('PollHub', () => {
  it('shares one request per URL between subscribers', async () => {
    const { hub, calls } = setup();
    const a = vi.fn();
    const b = vi.fn();
    hub.subscribe('/x', 10_000, a);
    hub.subscribe('/x', 10_000, b);
    await tick(0);
    expect(calls).toEqual(['/x']);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(hub.peek('/x')).toMatchObject({ status: 'ready', data: 1, stale: false });
    await tick(10_000);
    expect(calls).toHaveLength(2);
  });

  it('polls at the shortest period any subscriber asked for', async () => {
    const { hub, calls } = setup();
    hub.subscribe('/x', 60_000, () => {});
    await tick(0);
    hub.subscribe('/x', 10_000, () => {});
    await tick(10_000);
    expect(calls).toHaveLength(2);
  });

  it('pauses while hidden and catches up when visible again', async () => {
    const { hub, calls, setVisible } = setup();
    hub.subscribe('/x', 10_000, () => {});
    await tick(0);
    setVisible(false);
    await tick(50_000);
    expect(calls).toHaveLength(1);
    setVisible(true);
    await tick(0);
    expect(calls).toHaveLength(2);
  });

  it('backs off on errors and keeps the last good data as stale', async () => {
    const { hub, calls, replies } = setup();
    hub.subscribe('/x', 10_000, () => {});
    await tick(0); // ok
    replies.push(fail(), fail());
    await tick(10_000); // fail 1 → next in 20s
    expect(hub.peek('/x')).toMatchObject({ status: 'ready', data: 1, stale: true });
    await tick(10_000);
    expect(calls).toHaveLength(2);
    await tick(10_000); // fail 2 → next in 40s
    expect(calls).toHaveLength(3);
    await tick(39_999);
    expect(calls).toHaveLength(3);
    await tick(1); // success resets the period
    expect(hub.peek('/x')).toMatchObject({ status: 'ready', stale: false });
    await tick(10_000);
    expect(calls).toHaveLength(5);
  });

  it('reports an error state when there is no data yet', async () => {
    const { hub, replies } = setup();
    replies.push({ ok: false, code: 'unknownSymbol', equitiesUnavailable: true, network: false });
    hub.subscribe('/x', 10_000, () => {});
    await tick(0);
    expect(hub.peek('/x')).toMatchObject({
      status: 'error',
      code: 'unknownSymbol',
      equitiesUnavailable: true,
    });
  });

  it('keeps data briefly after the last subscriber leaves, then drops it', async () => {
    const { hub, calls } = setup();
    const off = hub.subscribe('/x', 10_000, () => {});
    await tick(0);
    off();
    await tick(5_000);
    hub.subscribe('/x', 10_000, () => {})(); // back within the period: no refetch
    expect(calls).toHaveLength(1);
    expect(hub.peek('/x')).not.toBeNull();
    await tick(30_000);
    expect(hub.peek('/x')).toBeNull();
    expect(calls).toHaveLength(1); // nothing polled while unsubscribed
  });

  it('refresh() refetches now for subscribers', async () => {
    const { hub, calls } = setup();
    hub.subscribe('/x', 60_000, () => {});
    await tick(0);
    hub.refresh('/x');
    await tick(0);
    expect(calls).toHaveLength(2);
  });

  it('counts consecutive network failures for the offline banner', async () => {
    const { hub, replies } = setup();
    const changed = vi.fn();
    hub.onConnectivity(changed);
    replies.push('throw', fail(true), 'throw');
    hub.subscribe('/x', 1_000, () => {});
    await tick(0);
    await tick(2_000);
    expect(hub.offline(3)).toBe(false);
    await tick(4_000);
    expect(hub.offline(3)).toBe(true);
    await tick(8_000); // success
    expect(hub.offline(3)).toBe(false);
    expect(changed).toHaveBeenCalledTimes(4);
  });

  it('does not fetch a URL first subscribed while hidden until the tab is shown', async () => {
    // e.g. a Forecast panel whose levels (and so URL) change once a minute in the background
    const { hub, calls, setVisible } = setup();
    setVisible(false);
    hub.subscribe('/new', 10_000, () => {});
    await tick(60_000);
    expect(calls).toEqual([]);
    setVisible(true);
    await tick(0);
    expect(calls).toEqual(['/new']);
  });

  it('keeps no timers running while hidden', async () => {
    const { hub, setVisible } = setup();
    hub.subscribe('/x', 10_000, () => {});
    await tick(0);
    setVisible(false);
    await tick(10_000); // the poll comes due while hidden
    expect(vi.getTimerCount()).toBe(0);
    setVisible(true);
    await tick(0);
    expect(hub.peek('/x')).toMatchObject({ data: 2 });
  });
});
