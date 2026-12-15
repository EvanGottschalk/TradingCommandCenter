// Building blocks for scores: feature normalization, weighted means and confidence.
// Every function is causal: the value at bar i uses bars ≤ i only.

import {
  CONFIDENCE,
  NORMALIZATION,
  PENDING_COMPONENTS,
  type ScoreComponentId,
} from '@tcc/config/scoring';
import { nans, type Series } from '../indicators/util';
import { signedToScore } from '../score';

const finite = Number.isFinite;
export const clampUnit = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * Scale a signed feature by its trailing root-mean-square, clip at ±clip and map to −1…+1.
 * This is a z-score about zero (not about the rolling mean), so a persistent trend keeps its sign.
 */
export function rmsNormalize(
  x: readonly number[],
  window: number = NORMALIZATION.window,
  minSamples: number = NORMALIZATION.minSamples,
  clip: number = NORMALIZATION.clip,
): Series {
  const out = nans(x.length);
  let sumSq = 0;
  let count = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i]!;
    if (finite(v)) {
      sumSq += v * v;
      count++;
    }
    const old = i - window;
    if (old >= 0 && finite(x[old]!)) {
      sumSq -= x[old]! * x[old]!;
      count--;
    }
    if (!finite(v) || count < minSamples) continue;
    const rms = Math.sqrt(Math.max(0, sumSq) / count);
    out[i] = rms === 0 ? 0 : Math.max(-clip, Math.min(clip, v / rms)) / clip;
  }
  return out;
}

/** Divide by `scale` and clamp to −1…+1 (for features that already have a natural range). */
export const bounded = (x: readonly number[], scale: number): Series =>
  x.map((v) => (finite(v) ? clampUnit(v / scale) : NaN));

/** Weighted mean of several series at each bar, skipping missing values (NaN if none). */
export function weightedSeries(
  parts: readonly { series: readonly number[]; weight: number }[],
  length: number,
): Series {
  const out = nans(length);
  for (let i = 0; i < length; i++) {
    let sum = 0;
    let w = 0;
    for (const p of parts) {
      const v = p.series[i];
      if (v !== undefined && finite(v) && p.weight > 0) {
        sum += v * p.weight;
        w += p.weight;
      }
    }
    if (w > 0) out[i] = sum / w;
  }
  return out;
}

/** A component from its features, using the component's feature weights. */
export function componentFrom(
  features: Record<string, Series>,
  weights: Record<string, number>,
  length: number,
): Series {
  return weightedSeries(
    Object.entries(features).map(([id, series]) => ({ series, weight: weights[id] ?? 0 })),
    length,
  );
}

export interface Combined {
  signed: number; // −1…+1, NaN when nothing is present
  coverage: number; // Share of applicable weight present
  agreement: number; // |Σ w·s| / Σ w·|s|: 1 when every component points the same way
}

/**
 * Combine component values (−1…+1) with weights. Missing components give their weight to the
 * others. Pending components (not built yet) don't count against coverage.
 */
export function combine(
  values: Partial<Record<ScoreComponentId, number>>,
  weights: Record<ScoreComponentId, number>,
  applicable: readonly ScoreComponentId[],
): Combined {
  let sum = 0;
  let wPresent = 0;
  let wApplicable = 0;
  let absSum = 0;
  for (const id of applicable) {
    const w = weights[id] ?? 0;
    if (w <= 0) continue;
    if (PENDING_COMPONENTS[id] === undefined) wApplicable += w;
    const v = values[id];
    if (v === undefined || !finite(v)) continue;
    sum += w * v;
    absSum += w * Math.abs(v);
    wPresent += w;
  }
  if (wPresent === 0) return { signed: NaN, coverage: 0, agreement: 0 };
  return {
    signed: sum / wPresent,
    coverage: wApplicable > 0 ? Math.min(1, wPresent / wApplicable) : 0,
    agreement: absSum > 0 ? Math.abs(sum) / absSum : 0,
  };
}

/** Volatility-regime factor: wider bands (higher percentile) mean more conviction, more so when
 *  the score is bearish (plan §5.2: expanding volatility in a downtrend counts more). */
export function regimeFactor(rank: number, signed: number): number {
  if (!finite(rank)) return CONFIDENCE.regimeBase + CONFIDENCE.regimeExpansion / 2;
  const bonus = signed < 0 ? CONFIDENCE.bearishExpansionBonus * rank : 0;
  return Math.min(1, CONFIDENCE.regimeBase + CONFIDENCE.regimeExpansion * rank + bonus);
}

/** Rolling percentile rank (0–1) of each value among the trailing `lookback` finite values. */
export function rollingPercentileRank(x: readonly number[], lookback: number): Series {
  const out = nans(x.length);
  for (let i = 0; i < x.length; i++) {
    const current = x[i]!;
    if (!finite(current)) continue;
    let below = 0;
    let seen = 0;
    for (let j = i; j >= 0 && seen < lookback; j--) {
      const v = x[j]!;
      if (!finite(v)) continue;
      seen++;
      if (v < current) below++;
    }
    if (seen >= 2) out[i] = below / (seen - 1);
  }
  return out;
}

/** Index of the last element of ascending `ts` that is ≤ t (−1 if none). */
export function indexAtOrBefore(ts: readonly number[], t: number): number {
  let lo = 0;
  let hi = ts.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (ts[mid]! <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** Signed (−1…+1) → score scale (0–100), rounded to one decimal; null when missing. */
export function toScore(signed: number): number | null {
  if (!finite(signed)) return null;
  return round1(signedToScore(signed));
}

export const round1 = (v: number) => Math.round(v * 10) / 10;
