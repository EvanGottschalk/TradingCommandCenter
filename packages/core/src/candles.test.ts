import { describe, expect, it } from 'vitest';
import {
  aggregateCandles,
  applyTradeBatch,
  bucketStart,
  mergeCandles,
  type TradeBatch,
} from './candles';
import type { Candle } from './types';

const MIN = 60_000;
const c = (ts: number, o: number, h: number, l: number, cl: number, v = 1): Candle => ({
  ts,
  open: o,
  high: h,
  low: l,
  close: cl,
  volume: v,
});
const batch = (ts: number, price: number, extra: Partial<TradeBatch> = {}): TradeBatch => ({
  symbol: 'BTC',
  ts,
  price,
  high: price,
  low: price,
  volume: 1,
  count: 1,
  ...extra,
});

describe('bucketStart', () => {
  it('aligns to the interval from the Unix epoch (UTC)', () => {
    expect(bucketStart(Date.UTC(2026, 0, 1, 5, 59, 59), 14_400)).toBe(Date.UTC(2026, 0, 1, 4));
    expect(bucketStart(Date.UTC(2026, 0, 1, 23, 0), 86_400)).toBe(Date.UTC(2026, 0, 1));
    expect(bucketStart(5 * MIN + 1, 300)).toBe(5 * MIN);
  });
});

describe('aggregateCandles', () => {
  it('rolls 1h bars into 4h bars', () => {
    const h = 3_600_000;
    const out = aggregateCandles(
      [
        c(0, 10, 12, 9, 11),
        c(h, 11, 15, 10, 14),
        c(2 * h, 14, 14, 8, 9),
        c(3 * h, 9, 10, 9, 10),
        c(4 * h, 10, 11, 10, 11),
      ],
      14_400,
    );
    expect(out).toEqual([c(0, 10, 15, 8, 10, 4), c(4 * h, 10, 11, 10, 11, 1)]);
  });
});

describe('applyTradeBatch', () => {
  it('updates the current bar', () => {
    const r = applyTradeBatch(c(0, 10, 11, 9, 10), batch(30_000, 12, { low: 8, volume: 2 }), 60);
    expect(r).toEqual({ isNew: false, bar: c(0, 10, 12, 8, 12, 3) });
  });
  it('starts a new bar at the previous close', () => {
    const r = applyTradeBatch(c(0, 10, 11, 9, 10), batch(MIN + 5, 12), 60);
    expect(r).toEqual({ isNew: true, bar: c(MIN, 10, 12, 10, 12, 1) });
  });
  it('starts the first bar at the trade price', () => {
    expect(applyTradeBatch(undefined, batch(MIN, 7), 60)?.bar).toEqual(c(MIN, 7, 7, 7, 7, 1));
  });
  it('ignores batches older than the last bar', () => {
    expect(applyTradeBatch(c(2 * MIN, 1, 1, 1, 1), batch(MIN, 5), 60)).toBeNull();
  });
});

describe('mergeCandles', () => {
  it('replaces by timestamp and sorts', () => {
    const out = mergeCandles(
      [c(MIN, 1, 1, 1, 1), c(0, 2, 2, 2, 2)],
      [c(MIN, 3, 3, 3, 3), c(2 * MIN, 4, 4, 4, 4)],
    );
    expect(out.map((x) => [x.ts, x.open])).toEqual([
      [0, 2],
      [MIN, 3],
      [2 * MIN, 4],
    ]);
  });
});
