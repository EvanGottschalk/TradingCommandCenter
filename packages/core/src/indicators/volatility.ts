// Volatility: true range, ATR, Bollinger Bands, Keltner Channels and realized-volatility
// estimators. Realized volatility is per bar (not annualized); see annualizeVolatility().

import { ema, sma, wilder } from './moving-averages';
import { nans, rollingStdDev, type Series } from './util';

/** True range (TA-Lib TRANGE): undefined on the first bar, which has no previous close. */
export function trueRange(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
) {
  const out = nans(close.length);
  for (let i = 1; i < close.length; i++) {
    const prev = close[i - 1]!;
    out[i] = Math.max(high[i]!, prev) - Math.min(low[i]!, prev);
  }
  return out;
}

/** Average true range (TA-Lib ATR): Wilder-smoothed true range. */
export function atr(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  period: number,
): Series {
  return wilder(trueRange(high, low, close), period);
}

export interface Bands {
  upper: Series;
  middle: Series;
  lower: Series;
}

/** Bollinger Bands (TA-Lib BBANDS with SMA, population standard deviation). */
export function bollinger(
  close: readonly number[],
  period: number,
  stdDev: number,
): Bands & { bandwidth: Series; percentB: Series } {
  const middle = sma(close, period);
  const sd = rollingStdDev(close, period);
  const n = close.length;
  const upper = nans(n);
  const lower = nans(n);
  const bandwidth = nans(n);
  const percentB = nans(n);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(middle[i])) continue;
    upper[i] = middle[i]! + stdDev * sd[i]!;
    lower[i] = middle[i]! - stdDev * sd[i]!;
    const width = upper[i]! - lower[i]!;
    bandwidth[i] = middle[i] ? width / middle[i]! : NaN;
    percentB[i] = width ? (close[i]! - lower[i]!) / width : 0.5;
  }
  return { upper, middle, lower, bandwidth, percentB };
}

/** Keltner Channels: EMA of close ± multiplier × ATR. */
export function keltner(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  emaPeriod: number,
  atrPeriod: number,
  multiplier: number,
): Bands {
  const middle = ema(close, emaPeriod);
  const range = atr(high, low, close, atrPeriod);
  const n = close.length;
  const upper = nans(n);
  const lower = nans(n);
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(middle[i]) || !Number.isFinite(range[i])) continue;
    upper[i] = middle[i]! + multiplier * range[i]!;
    lower[i] = middle[i]! - multiplier * range[i]!;
  }
  return { upper, middle, lower };
}

/** Close-to-close volatility: sample standard deviation of log returns over `period` returns. */
export function closeToCloseVol(close: readonly number[], period: number): Series {
  const out = nans(close.length);
  for (let i = period; i < close.length; i++) {
    let mean = 0;
    for (let j = i - period + 1; j <= i; j++) mean += Math.log(close[j]! / close[j - 1]!);
    mean /= period;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++)
      v += (Math.log(close[j]! / close[j - 1]!) - mean) ** 2;
    out[i] = Math.sqrt(v / (period - 1));
  }
  return out;
}

/** Parkinson (high–low) volatility estimator. */
export function parkinsonVol(high: readonly number[], low: readonly number[], period: number) {
  const out = nans(high.length);
  const k = 1 / (4 * period * Math.LN2);
  for (let i = period - 1; i < high.length; i++) {
    let s = 0;
    for (let j = i - period + 1; j <= i; j++) s += Math.log(high[j]! / low[j]!) ** 2;
    out[i] = Math.sqrt(k * s);
  }
  return out;
}

/** Garman–Klass volatility estimator (OHLC, no opening jumps). */
export function garmanKlassVol(
  open: readonly number[],
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  period: number,
): Series {
  const out = nans(close.length);
  const c = 2 * Math.LN2 - 1;
  for (let i = period - 1; i < close.length; i++) {
    let s = 0;
    for (let j = i - period + 1; j <= i; j++) {
      s += 0.5 * Math.log(high[j]! / low[j]!) ** 2 - c * Math.log(close[j]! / open[j]!) ** 2;
    }
    out[i] = Math.sqrt(Math.max(0, s / period));
  }
  return out;
}

/** Yang–Zhang volatility estimator (overnight/opening jumps + Rogers–Satchell intrabar). */
export function yangZhangVol(
  open: readonly number[],
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  period: number,
): Series {
  const out = nans(close.length);
  const k = 0.34 / (1.34 + (period + 1) / (period - 1));
  for (let i = period; i < close.length; i++) {
    let mo = 0;
    let mc = 0;
    for (let j = i - period + 1; j <= i; j++) {
      mo += Math.log(open[j]! / close[j - 1]!);
      mc += Math.log(close[j]! / open[j]!);
    }
    mo /= period;
    mc /= period;
    let vo = 0;
    let vc = 0;
    let rs = 0;
    for (let j = i - period + 1; j <= i; j++) {
      vo += (Math.log(open[j]! / close[j - 1]!) - mo) ** 2;
      vc += (Math.log(close[j]! / open[j]!) - mc) ** 2;
      rs +=
        Math.log(high[j]! / close[j]!) * Math.log(high[j]! / open[j]!) +
        Math.log(low[j]! / close[j]!) * Math.log(low[j]! / open[j]!);
    }
    const variance = vo / (period - 1) + k * (vc / (period - 1)) + (1 - k) * (rs / period);
    out[i] = Math.sqrt(Math.max(0, variance));
  }
  return out;
}

/** Scale a per-bar volatility to annual: × √(bars per year). */
export function annualizeVolatility(perBar: number, barsPerYear: number): number {
  return perBar * Math.sqrt(barsPerYear);
}
