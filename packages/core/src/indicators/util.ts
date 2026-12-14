// Shared helpers for indicator functions.
//
// Conventions for every indicator in this folder:
// - Inputs are plain number arrays (like TA-Lib), oldest first.
// - Outputs have the same length as the input; bars without enough history are NaN.
// - Warm-up and seeding follow TA-Lib, so values match TA-Lib's reference output (see
//   indicators.parity.test.ts). Leading NaNs in an input (e.g. an EMA of an RSI) are skipped.

import type { Candle } from '../types';

export type Series = number[];

export interface OhlcvSeries {
  ts: number[];
  open: number[];
  high: number[];
  low: number[];
  close: number[];
  volume: number[];
}

/** Split candles into per-field arrays. */
export function toSeries(bars: readonly Candle[]): OhlcvSeries {
  const n = bars.length;
  const s: OhlcvSeries = {
    ts: new Array<number>(n),
    open: new Array<number>(n),
    high: new Array<number>(n),
    low: new Array<number>(n),
    close: new Array<number>(n),
    volume: new Array<number>(n),
  };
  for (let i = 0; i < n; i++) {
    const b = bars[i]!;
    s.ts[i] = b.ts;
    s.open[i] = b.open;
    s.high[i] = b.high;
    s.low[i] = b.low;
    s.close[i] = b.close;
    s.volume[i] = b.volume;
  }
  return s;
}

export const nans = (n: number): Series => new Array<number>(n).fill(NaN);

/** Index of the first finite value, or the length if there is none. */
export function firstFinite(x: readonly number[]): number {
  let i = 0;
  while (i < x.length && !Number.isFinite(x[i])) i++;
  return i;
}

/** Last finite value of a series, or NaN. */
export function lastFinite(x: readonly number[]): number {
  for (let i = x.length - 1; i >= 0; i--) if (Number.isFinite(x[i])) return x[i]!;
  return NaN;
}

/** Highest value over the trailing window ending at each bar (window includes the bar). */
export function rollingMax(x: readonly number[], period: number): Series {
  const out = nans(x.length);
  for (let i = firstFinite(x) + period - 1; i < x.length; i++) {
    let m = -Infinity;
    for (let j = i - period + 1; j <= i; j++) if (x[j]! > m) m = x[j]!;
    out[i] = m;
  }
  return out;
}

/** Lowest value over the trailing window ending at each bar. */
export function rollingMin(x: readonly number[], period: number): Series {
  const out = nans(x.length);
  for (let i = firstFinite(x) + period - 1; i < x.length; i++) {
    let m = Infinity;
    for (let j = i - period + 1; j <= i; j++) if (x[j]! < m) m = x[j]!;
    out[i] = m;
  }
  return out;
}

/** Trailing sum over `period` bars (NaN until the window is full of finite values). */
export function rollingSum(x: readonly number[], period: number): Series {
  const out = nans(x.length);
  const start = firstFinite(x);
  for (let i = start + period - 1; i < x.length; i++) {
    let s = 0;
    for (let j = i - period + 1; j <= i; j++) s += x[j]!;
    out[i] = s;
  }
  return out;
}

/** Population standard deviation over a trailing window (TA-Lib STDDEV with nbDev = 1). */
export function rollingStdDev(x: readonly number[], period: number): Series {
  const out = nans(x.length);
  const start = firstFinite(x);
  for (let i = start + period - 1; i < x.length; i++) {
    let mean = 0;
    for (let j = i - period + 1; j <= i; j++) mean += x[j]!;
    mean /= period;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) v += (x[j]! - mean) ** 2;
    out[i] = Math.sqrt(v / period);
  }
  return out;
}

/** Least-squares slope per bar over a trailing window (TA-Lib LINEARREG_SLOPE). */
export function linregSlope(x: readonly number[], period: number): Series {
  const out = nans(x.length);
  const start = firstFinite(x);
  const sumX = (period * (period - 1)) / 2;
  const sumX2 = ((period - 1) * period * (2 * period - 1)) / 6;
  const denom = period * sumX2 - sumX * sumX;
  for (let i = start + period - 1; i < x.length; i++) {
    let sumY = 0;
    let sumXY = 0;
    for (let k = 0; k < period; k++) {
      const y = x[i - period + 1 + k]!;
      sumY += y;
      sumXY += k * y;
    }
    out[i] = (period * sumXY - sumX * sumY) / denom;
  }
  return out;
}

/** Percentile rank (0–1) of the last finite value among the trailing `lookback` finite values. */
export function percentileRank(x: readonly number[], lookback: number): number {
  const window: number[] = [];
  for (let i = x.length - 1; i >= 0 && window.length < lookback; i--) {
    if (Number.isFinite(x[i])) window.push(x[i]!);
  }
  if (window.length < 2) return NaN;
  const current = window[0]!;
  let below = 0;
  for (const v of window) if (v < current) below++;
  return below / (window.length - 1);
}
