// Volume / flow: VWAP with deviation bands, OBV, Chaikin A/D and Money Flow, MFI, volume
// profile. Cumulative volume delta needs trade sides and is not computed from candles.

import { nans, rollingSum, type Series } from './util';

/**
 * Anchored VWAP: resets whenever the period key changes (see sessions.ts). `stdDev` is the
 * volume-weighted standard deviation of typical price around the VWAP, for ±k bands.
 */
export function vwap(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  volume: readonly number[],
  keys: readonly number[],
): { vwap: Series; stdDev: Series } {
  const n = close.length;
  const out = nans(n);
  const sd = nans(n);
  // Weighted running mean/variance (West's update): stable where Σv·tp² − VWAP² is not.
  let weight = 0;
  let mean = 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    if (i === 0 || keys[i] !== keys[i - 1]) {
      weight = 0;
      mean = 0;
      sumSq = 0;
    }
    const tp = (high[i]! + low[i]! + close[i]!) / 3;
    const w = volume[i]!;
    if (w > 0) {
      weight += w;
      const delta = tp - mean;
      mean += (w / weight) * delta;
      sumSq += w * delta * (tp - mean);
    }
    out[i] = weight > 0 ? mean : tp;
    sd[i] = weight > 0 ? Math.sqrt(Math.max(0, sumSq / weight)) : 0;
  }
  return { vwap: out, stdDev: sd };
}

/** On-Balance Volume (TA-Lib OBV: starts at the first bar's volume). */
export function obv(close: readonly number[], volume: readonly number[]): Series {
  const out = nans(close.length);
  let total = 0;
  for (let i = 0; i < close.length; i++) {
    if (i === 0) total = volume[0]!;
    else if (close[i]! > close[i - 1]!) total += volume[i]!;
    else if (close[i]! < close[i - 1]!) total -= volume[i]!;
    out[i] = total;
  }
  return out;
}

/** Money-flow volume per bar: close location in the bar's range × volume (0 if no range). */
function moneyFlowVolume(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  volume: readonly number[],
): Series {
  return close.map((c, i) => {
    const range = high[i]! - low[i]!;
    return range > 0 ? ((c - low[i]! - (high[i]! - c)) / range) * volume[i]! : 0;
  });
}

/** Chaikin Accumulation/Distribution line (TA-Lib AD). */
export function accumulationDistribution(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  volume: readonly number[],
): Series {
  let total = 0;
  return moneyFlowVolume(high, low, close, volume).map((mfv) => (total += mfv));
}

/** Chaikin Money Flow: sum of money-flow volume ÷ sum of volume over `period` bars (−1…1). */
export function cmf(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  volume: readonly number[],
  period: number,
): Series {
  const flow = rollingSum(moneyFlowVolume(high, low, close, volume), period);
  const vol = rollingSum(volume, period);
  return flow.map((f, i) => (vol[i] ? f / vol[i]! : Number.isFinite(f) ? 0 : NaN));
}

/** Money Flow Index (TA-Lib MFI): volume-weighted RSI of typical price (0–100). */
export function mfi(
  high: readonly number[],
  low: readonly number[],
  close: readonly number[],
  volume: readonly number[],
  period: number,
): Series {
  const n = close.length;
  const tp = close.map((c, i) => (high[i]! + low[i]! + c) / 3);
  const pos = nans(n);
  const neg = nans(n);
  for (let i = 1; i < n; i++) {
    const flow = tp[i]! * volume[i]!;
    pos[i] = tp[i]! > tp[i - 1]! ? flow : 0;
    neg[i] = tp[i]! < tp[i - 1]! ? flow : 0;
  }
  const p = rollingSum(pos, period);
  const m = rollingSum(neg, period);
  return p.map((pv, i) => {
    if (!Number.isFinite(pv)) return NaN;
    const total = pv + m[i]!;
    return total ? (100 * pv) / total : 50;
  });
}

export interface VolumeProfile {
  bins: { low: number; high: number; volume: number }[];
  /** Point of control: middle of the bin with the most volume. */
  poc: number;
  valueAreaHigh: number;
  valueAreaLow: number;
}

/**
 * Volume profile of the last `lookback` bars. Each bar's volume is spread over the price bins
 * its high–low range covers, in proportion to the overlap. The value area grows from the POC
 * toward the heavier neighbouring bin until it holds `valueAreaPct` of the volume.
 */
export function volumeProfile(
  high: readonly number[],
  low: readonly number[],
  volume: readonly number[],
  lookback: number,
  binCount: number,
  valueAreaPct: number,
): VolumeProfile | null {
  const from = Math.max(0, high.length - lookback);
  if (from >= high.length) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = from; i < high.length; i++) {
    lo = Math.min(lo, low[i]!);
    hi = Math.max(hi, high[i]!);
  }
  const size = (hi - lo) / binCount;
  const vol = new Array<number>(binCount).fill(0);
  const binOf = (price: number) => Math.min(binCount - 1, Math.floor((price - lo) / size));
  for (let i = from; i < high.length; i++) {
    const h = high[i]!;
    const l = low[i]!;
    if (!(size > 0) || h === l) {
      vol[size > 0 ? binOf(l) : 0]! += volume[i]!;
      continue;
    }
    for (let b = binOf(l); b <= binOf(h); b++) {
      const overlap = Math.min(h, lo + (b + 1) * size) - Math.max(l, lo + b * size);
      if (overlap > 0) vol[b]! += (volume[i]! * overlap) / (h - l);
    }
  }
  let poc = 0;
  for (let b = 1; b < binCount; b++) if (vol[b]! > vol[poc]!) poc = b;
  const total = vol.reduce((a, b) => a + b, 0);
  let acc = vol[poc]!;
  let top = poc;
  let bottom = poc;
  while (acc < total * valueAreaPct && (top < binCount - 1 || bottom > 0)) {
    const up = top < binCount - 1 ? vol[top + 1]! : -1;
    const down = bottom > 0 ? vol[bottom - 1]! : -1;
    if (up >= down) acc += vol[++top]!;
    else acc += vol[--bottom]!;
  }
  return {
    bins: vol.map((v, b) => ({ low: lo + b * size, high: lo + (b + 1) * size, volume: v })),
    poc: lo + (poc + 0.5) * size,
    valueAreaHigh: lo + (top + 1) * size,
    valueAreaLow: lo + bottom * size,
  };
}
