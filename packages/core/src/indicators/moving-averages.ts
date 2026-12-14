// Moving averages. EMA and Wilder smoothing are seeded with a simple average of the first
// `period` values, as TA-Lib does.

import { firstFinite, nans, type Series } from './util';

/** Simple moving average (TA-Lib SMA). */
export function sma(x: readonly number[], period: number): Series {
  const out = nans(x.length);
  const start = firstFinite(x);
  let sum = 0;
  for (let i = start; i < x.length; i++) {
    sum += x[i]!;
    if (i - start >= period) sum -= x[i - period]!;
    if (i - start >= period - 1) out[i] = sum / period;
  }
  return out;
}

/**
 * Exponential moving average with smoothing `k`, seeded with the SMA of the `period` values
 * ending at `seedEnd` (default: the first full window). TA-Lib's MACD seeds its fast EMA later
 * than a standalone EMA would, which is why the seed position can be chosen.
 */
export function emaWith(x: readonly number[], period: number, k: number, seedEnd?: number): Series {
  const out = nans(x.length);
  const end = seedEnd ?? firstFinite(x) + period - 1;
  if (end >= x.length || end - period + 1 < 0) return out;
  let prev = 0;
  for (let j = end - period + 1; j <= end; j++) prev += x[j]!;
  prev /= period;
  out[end] = prev;
  for (let i = end + 1; i < x.length; i++) {
    prev = (x[i]! - prev) * k + prev;
    out[i] = prev;
  }
  return out;
}

/** Exponential moving average (TA-Lib EMA): k = 2 / (period + 1). */
export function ema(x: readonly number[], period: number): Series {
  return emaWith(x, period, 2 / (period + 1));
}

/** Wilder's smoothing (RMA): k = 1 / period. */
export function wilder(x: readonly number[], period: number): Series {
  return emaWith(x, period, 1 / period);
}
