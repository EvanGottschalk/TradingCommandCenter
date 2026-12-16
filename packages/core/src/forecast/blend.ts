// Blending model results into one answer (Plans/5 §2): a weighted mixture of the models' CDFs and
// probabilities, the question's headline probability, time-to-hit quantiles and confidence from
// how much the models disagree.
import { FORECAST, type ForecastQuestion } from '@tcc/config/forecast';
import type { ForecastRequest, ModelResult, ModelSummary, TimeQuantiles } from './types';

const lastOf = (x: readonly number[]) => x[x.length - 1] ?? 0;

export function summarize(r: ModelResult): ModelSummary {
  const pLowerFirst = lastOf(r.firstLowerCdf);
  const pUpperFirst = lastOf(r.firstUpperCdf);
  const pNeither = Math.max(0, 1 - pLowerFirst - pUpperFirst);
  return {
    pLowerFirst,
    pUpperFirst,
    pNeither,
    pTouchLower: lastOf(r.touchLowerCdf),
    pTouchUpper: lastOf(r.touchUpperCdf),
    pEither: 1 - pNeither,
    pBelow: r.pBelow,
    pAbove: r.pAbove,
    pBetween: Math.max(0, 1 - r.pBelow - r.pAbove),
  };
}

/** Weighted mixture (weights need not sum to 1; they are normalized). */
export function blendResults(
  parts: readonly { result: ModelResult; weight: number }[],
): ModelResult {
  const total = parts.reduce((s, p) => s + p.weight, 0);
  const H = parts[0]?.result.firstLowerCdf.length ?? 0;
  const mix = (pick: (r: ModelResult) => readonly number[]) => {
    const out = new Array<number>(H).fill(0);
    for (const p of parts) {
      const arr = pick(p.result);
      for (let k = 0; k < H; k++) out[k]! += (p.weight / total) * arr[k]!;
    }
    return out;
  };
  return {
    firstLowerCdf: mix((r) => r.firstLowerCdf),
    firstUpperCdf: mix((r) => r.firstUpperCdf),
    touchLowerCdf: mix((r) => r.touchLowerCdf),
    touchUpperCdf: mix((r) => r.touchUpperCdf),
    pBelow: parts.reduce((s, p) => s + (p.weight / total) * p.result.pBelow, 0),
    pAbove: parts.reduce((s, p) => s + (p.weight / total) * p.result.pAbove, 0),
  };
}

/**
 * The question's headline probability: Q1 upper hit first, Q2 at/above the upper level at the
 * horizon, Q3 the target touched, Q4 either level touched.
 */
export function headlineOf(
  question: ForecastQuestion,
  request: Pick<ForecastRequest, 'lower' | 'upper'>,
  s: ModelSummary,
): number {
  switch (question) {
    case 'q1':
      return s.pUpperFirst;
    case 'q2':
      return s.pAbove;
    case 'q3':
      return request.lower !== null ? s.pTouchLower : s.pTouchUpper;
    case 'q4':
      return s.pEither;
  }
}

/**
 * Probability of an event within the horizon and quantiles of its time (ms), conditional on it
 * happening, from its CDF over steps; linear between step closes.
 */
export function timeQuantiles(
  cdf: readonly number[],
  stepMs: readonly number[],
  qs: readonly number[] = FORECAST.timeQuantiles,
): TimeQuantiles {
  const p = lastOf(cdf);
  return {
    probability: p,
    quantiles: qs.map((q) => {
      if (!(p > 1e-6)) return { q, ms: null };
      const target = q * p;
      for (let k = 0; k < cdf.length; k++) {
        if (cdf[k]! >= target) {
          const prev = k > 0 ? cdf[k - 1]! : 0;
          const t0 = k > 0 ? stepMs[k - 1]! : 0;
          const frac = cdf[k]! > prev ? (target - prev) / (cdf[k]! - prev) : 1;
          return { q, ms: t0 + frac * (stepMs[k]! - t0) };
        }
      }
      return { q, ms: stepMs[stepMs.length - 1] ?? null };
    }),
  };
}

/** Sum of two CDFs (first exit through either side). */
export function addCdfs(a: readonly number[], b: readonly number[]): number[] {
  return a.map((x, k) => Math.min(1, x + b[k]!));
}

/** Confidence from the weighted standard deviation of the models' headline probabilities. */
export function confidenceOf(entries: readonly { headline: number; weight: number }[]): {
  label: 'high' | 'medium' | 'low';
  score: number;
  spread: number;
  sd: number;
} {
  const used = entries.filter((e) => e.weight > 0);
  const total = used.reduce((s, e) => s + e.weight, 0);
  if (!used.length || !(total > 0)) return { label: 'low', score: 0, spread: 0, sd: 0 };
  const mean = used.reduce((s, e) => s + e.weight * e.headline, 0) / total;
  const sd = Math.sqrt(used.reduce((s, e) => s + e.weight * (e.headline - mean) ** 2, 0) / total);
  const hs = used.map((e) => e.headline);
  const spread = Math.max(...hs) - Math.min(...hs);
  const c = FORECAST.confidence;
  const label =
    used.length < 2 ? 'low' : sd < c.highBelow ? 'high' : sd < c.mediumBelow ? 'medium' : 'low';
  return { label, score: Math.max(0, 1 - sd / c.zeroAt), spread, sd };
}
