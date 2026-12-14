// Trend: MACD, DMI/ADX, Supertrend, Ichimoku, regression slope.

import { ema, emaWith } from './moving-averages';
import { firstFinite, nans, rollingMax, rollingMin, type Series } from './util';
import { atr } from './volatility';

/**
 * MACD (TA-Lib MACD). As in TA-Lib, the fast EMA is seeded at the same bar as the slow EMA,
 * so the line starts once the slow EMA exists and the signal is an EMA of the line.
 */
export function macd(
  x: readonly number[],
  fast: number,
  slow: number,
  signal: number,
): { macd: Series; signal: Series; histogram: Series } {
  const [f, s] = fast < slow ? [fast, slow] : [slow, fast];
  const seedEnd = firstFinite(x) + s - 1;
  const slowEma = ema(x, s);
  const fastEma = emaWith(x, f, 2 / (f + 1), seedEnd);
  const line = x.map((_, i) => fastEma[i]! - slowEma[i]!);
  const sig = ema(line, signal);
  return { macd: line, signal: sig, histogram: line.map((v, i) => v - sig[i]!) };
}

/**
 * Directional Movement: +DI, −DI and ADX (TA-Lib PLUS_DI / MINUS_DI / ADX). DM and true range
 * are Wilder-smoothed; ADX is the Wilder average of DX, seeded with the mean of the first
 * `period` DX values.
 */
export function dmi(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  period: number,
): { plusDi: Series; minusDi: Series; adx: Series } {
  const n = close.length;
  const plusDi = nans(n);
  const minusDi = nans(n);
  const adx = nans(n);
  if (n <= period) return { plusDi, minusDi, adx };

  let pDM = 0;
  let mDM = 0;
  let tr = 0;
  const step = (i: number, smooth: boolean) => {
    const up = high[i]! - high[i - 1]!;
    const down = low[i - 1]! - low[i]!;
    const p = up > 0 && up > down ? up : 0;
    const m = down > 0 && down > up ? down : 0;
    const prev = close[i - 1]!;
    const t = Math.max(high[i]!, prev) - Math.min(low[i]!, prev);
    if (smooth) {
      pDM = pDM - pDM / period + p;
      mDM = mDM - mDM / period + m;
      tr = tr - tr / period + t;
    } else {
      pDM += p;
      mDM += m;
      tr += t;
    }
  };
  for (let i = 1; i < period; i++) step(i, false);

  let sumDx = 0;
  let prevAdx = NaN;
  for (let i = period; i < n; i++) {
    step(i, true);
    const pdi = tr ? (100 * pDM) / tr : 0;
    const mdi = tr ? (100 * mDM) / tr : 0;
    plusDi[i] = pdi;
    minusDi[i] = mdi;
    const dx = pdi + mdi ? (100 * Math.abs(pdi - mdi)) / (pdi + mdi) : 0;
    if (i < 2 * period - 1) {
      sumDx += dx;
    } else if (i === 2 * period - 1) {
      prevAdx = (sumDx + dx) / period;
      adx[i] = prevAdx;
    } else {
      prevAdx = (prevAdx * (period - 1) + dx) / period;
      adx[i] = prevAdx;
    }
  }
  return { plusDi, minusDi, adx };
}

/**
 * Supertrend (TradingView definition): ATR bands around the bar midpoint that only tighten,
 * flipping trend when the close crosses the active band. `trend` is +1 (up) or −1 (down).
 * The first bar with an ATR starts in a downtrend, as on TradingView.
 */
export function supertrend(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  period: number,
  multiplier: number,
): { line: Series; trend: Series } {
  const n = close.length;
  const range = atr(high, low, close, period);
  const line = nans(n);
  const trend = nans(n);
  let upper = NaN;
  let lower = NaN;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(range[i])) continue;
    const mid = (high[i]! + low[i]!) / 2;
    const basicUpper = mid + multiplier * range[i]!;
    const basicLower = mid - multiplier * range[i]!;
    const first = !Number.isFinite(upper);
    const prevClose = close[i - 1]!;
    upper = first || basicUpper < upper || prevClose > upper ? basicUpper : upper;
    lower = first || basicLower > lower || prevClose < lower ? basicLower : lower;
    let dir: number;
    if (first) dir = -1;
    else if (trend[i - 1] === -1) dir = close[i]! > upper ? 1 : -1;
    else dir = close[i]! < lower ? -1 : 1;
    trend[i] = dir;
    line[i] = dir === 1 ? lower : upper;
  }
  return { line, trend };
}

export interface Ichimoku {
  tenkan: Series;
  kijun: Series;
  /** Leading span A computed at each bar; plotted `displacement − 1` bars ahead. */
  spanA: Series;
  /** Leading span B computed at each bar; plotted `displacement − 1` bars ahead. */
  spanB: Series;
  displacement: number;
}

const midpoint = (high: readonly number[], low: readonly number[], period: number) => {
  const hh = rollingMax(high, period);
  const ll = rollingMin(low, period);
  return hh.map((h, i) => (h + ll[i]!) / 2);
};

/**
 * Ichimoku Kinko Hyo. The chikou span is the close plotted `displacement − 1` bars back;
 * leading spans are plotted `displacement − 1` bars ahead (TradingView's convention, where the
 * current bar counts as the first of the displacement).
 */
export function ichimoku(
  high: readonly number[],
  low: readonly number[],
  conversion: number,
  base: number,
  spanBPeriod: number,
  displacement: number,
): Ichimoku {
  const tenkan = midpoint(high, low, conversion);
  const kijun = midpoint(high, low, base);
  return {
    tenkan,
    kijun,
    spanA: tenkan.map((t, i) => (t + kijun[i]!) / 2),
    spanB: midpoint(high, low, spanBPeriod),
    displacement,
  };
}

/** The cloud (spans A and B) that sits under bar `i`. */
export function ichimokuCloudAt(ich: Ichimoku, i: number): { spanA: number; spanB: number } {
  const j = i - (ich.displacement - 1);
  return { spanA: ich.spanA[j] ?? NaN, spanB: ich.spanB[j] ?? NaN };
}
