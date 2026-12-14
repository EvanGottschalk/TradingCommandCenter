// Momentum: RSI, Stochastic RSI, Rate of Change, Williams %R.
// Where TA-Lib returns 0 for a flat window (no range), these return the neutral midpoint.

import { sma } from './moving-averages';
import { firstFinite, nans, rollingMax, rollingMin, type Series } from './util';

/** Relative Strength Index (TA-Lib RSI, Wilder smoothing seeded with simple averages). */
export function rsi(x: readonly number[], period: number): Series {
  const out = nans(x.length);
  const start = firstFinite(x);
  if (start + period >= x.length) return out;
  let gain = 0;
  let loss = 0;
  for (let i = start + 1; i <= start + period; i++) {
    const d = x[i]! - x[i - 1]!;
    if (d > 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  const value = () => (gain + loss === 0 ? 50 : (100 * gain) / (gain + loss));
  out[start + period] = value();
  for (let i = start + period + 1; i < x.length; i++) {
    const d = x[i]! - x[i - 1]!;
    gain = (gain * (period - 1) + (d > 0 ? d : 0)) / period;
    loss = (loss * (period - 1) + (d < 0 ? -d : 0)) / period;
    out[i] = value();
  }
  return out;
}

/** Stochastic oscillator of any series over `period` bars (0–100). */
export function stochOf(x: readonly number[], period: number): Series {
  const hh = rollingMax(x, period);
  const ll = rollingMin(x, period);
  return x.map((v, i) => {
    if (!Number.isFinite(hh[i])) return NaN;
    const range = hh[i]! - ll[i]!;
    return range ? (100 * (v - ll[i]!)) / range : 50;
  });
}

/**
 * Stochastic RSI. smoothK = 1 gives TA-Lib STOCHRSI's fastK; D is the SMA of K (TA-Lib fastD).
 */
export function stochRsi(
  close: readonly number[],
  rsiPeriod: number,
  stochPeriod: number,
  smoothK: number,
  smoothD: number,
): { k: Series; d: Series } {
  const raw = stochOf(rsi(close, rsiPeriod), stochPeriod);
  const k = smoothK > 1 ? sma(raw, smoothK) : raw;
  return { k, d: sma(k, smoothD) };
}

/** Rate of change in percent (TA-Lib ROC). */
export function roc(x: readonly number[], period: number): Series {
  return x.map((v, i) => {
    if (i < period) return NaN;
    const prev = x[i - period]!;
    return prev ? (v / prev - 1) * 100 : 0;
  });
}

/** Williams %R (TA-Lib WILLR): −100 (at the low) … 0 (at the high). */
export function willr(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  period: number,
): Series {
  const hh = rollingMax(high, period);
  const ll = rollingMin(low, period);
  return close.map((c, i) => {
    if (!Number.isFinite(hh[i])) return NaN;
    const range = hh[i]! - ll[i]!;
    return range ? (-100 * (hh[i]! - c)) / range : -50;
  });
}
