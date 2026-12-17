// Forecast accuracy experiment (Plans/7 §3–5): a time holdout, offline re-blending of per-model
// records with other weights, and a paired Brier comparison with a cluster bootstrap. Clusters are
// (interval, origin time): symbols forecast at the same moment move together, so they are
// resampled together.
import {
  FORECAST,
  FORECAST_EXPERIMENT,
  FORECAST_MODELS,
  type ForecastModelId,
  type ForecastQuestion,
} from '@tcc/config/forecast';
import type { CandleInterval } from '@tcc/config/timeframes';
import { seededRandom } from '../risk/distributions';
import { applyIsotonic, brier, fitIsotonic, type CalibrationRecord } from './calibration';

const originOf = (r: CalibrationRecord) => `${r.interval}|${r.originTs ?? 0}`;
const keyOf = (r: CalibrationRecord) => `${r.symbol ?? ''}|${originOf(r)}|${r.question}`;

/**
 * Split by time within each interval: the newest `holdoutShare` of the distinct origin times is
 * the holdout. Every symbol forecast at one moment lands on the same side.
 */
export function splitByTime<R extends CalibrationRecord>(
  records: readonly R[],
  holdoutShare: number = FORECAST_EXPERIMENT.holdoutShare,
): { fit: R[]; holdout: R[] } {
  const times = new Map<CandleInterval, number[]>();
  for (const r of records) {
    const list = times.get(r.interval) ?? [];
    list.push(r.originTs ?? 0);
    times.set(r.interval, list);
  }
  const cutAt = new Map<CandleInterval, number>();
  for (const [iv, list] of times) {
    const distinct = [...new Set(list)].sort((a, b) => a - b);
    const fitCount = Math.round(distinct.length * (1 - holdoutShare));
    cutAt.set(iv, distinct[fitCount] ?? Infinity);
  }
  const fit: R[] = [];
  const holdout: R[] = [];
  for (const r of records) {
    if ((r.originTs ?? 0) >= cutAt.get(r.interval)!) holdout.push(r);
    else fit.push(r);
  }
  return { fit, holdout };
}

/** Blend weights with the analog's share set to `analogShare` (others keep their proportions). */
export function weightsWithAnalogShare(analogShare: number): Record<ForecastModelId, number> {
  const base = FORECAST.weights;
  const rest = 1 - base.analog;
  const out = {} as Record<ForecastModelId, number>;
  for (const id of FORECAST_MODELS) {
    out[id] = id === 'analog' ? analogShare : ((1 - analogShare) * base[id]) / rest;
  }
  return out;
}

/**
 * Re-blend `questions` from per-model records with other weights. The blend's headline is a
 * weighted mean of the models' headlines (the blend mixes CDFs linearly), with the analog's
 * weight scaled by its sample sufficiency, as live. Other questions keep their blend records.
 */
export function reblend(
  records: readonly CalibrationRecord[],
  weights: Record<ForecastModelId, number>,
  questions: readonly ForecastQuestion[],
): CalibrationRecord[] {
  const redo = new Set(questions);
  const groups = new Map<string, CalibrationRecord[]>();
  const out: CalibrationRecord[] = [];
  for (const r of records) {
    if (!redo.has(r.question)) {
      if (r.model === 'blend') out.push(r);
      continue;
    }
    const k = `${r.variant ?? 'base'}|${keyOf(r)}`;
    const list = groups.get(k) ?? [];
    list.push(r);
    groups.set(k, list);
  }
  for (const list of groups.values()) {
    const blend = list.find((r) => r.model === 'blend');
    if (!blend) continue;
    let sw = 0;
    let sp = 0;
    for (const r of list) {
      if (r.model === 'blend') continue;
      const w = weights[r.model] * (r.model === 'analog' ? (r.analogFactor ?? 1) : 1);
      sw += w;
      sp += w * r.p;
    }
    out.push({ ...blend, p: sw > 0 ? sp / sw : blend.p });
  }
  return out;
}

/** Isotonic map fitted per question on `fit` blend records, applied to `target` blend records. */
export function isotonicByQuestion(
  fit: readonly CalibrationRecord[],
  target: readonly CalibrationRecord[],
): CalibrationRecord[] {
  const maps = new Map<ForecastQuestion, ReturnType<typeof fitIsotonic>>();
  return target.map((r) => {
    let map = maps.get(r.question);
    if (!map) {
      map = fitIsotonic(fit.filter((f) => f.model === 'blend' && f.question === r.question));
      maps.set(r.question, map);
    }
    return { ...r, p: applyIsotonic(map, r.p) };
  });
}

export interface PairedComparison {
  n: number;
  clusters: number;
  baseBrier: number | null;
  variantBrier: number | null;
  /** Mean of (variant − base) squared errors: negative = the variant is better. */
  meanDiff: number | null;
  lo: number | null;
  hi: number | null;
}

/**
 * Paired Brier difference of two sets of blend records on the same questions, with a percentile
 * cluster bootstrap interval. Records are matched on (symbol, interval, origin, question).
 */
export function pairedComparison(
  base: readonly CalibrationRecord[],
  variant: readonly CalibrationRecord[],
  opts: { iterations: number; seed: number; interval: number } = FORECAST_EXPERIMENT.bootstrap,
): PairedComparison {
  const byKey = new Map<string, CalibrationRecord>();
  for (const r of base) if (r.model === 'blend') byKey.set(keyOf(r), r);
  const clusters = new Map<string, { sum: number; n: number }>();
  const pairsB: { p: number; y: number }[] = [];
  const pairsV: { p: number; y: number }[] = [];
  for (const v of variant) {
    if (v.model !== 'blend') continue;
    const b = byKey.get(keyOf(v));
    if (!b) continue;
    pairsB.push(b);
    pairsV.push(v);
    const d = (v.p - v.y) ** 2 - (b.p - b.y) ** 2;
    const c = clusters.get(originOf(v)) ?? { sum: 0, n: 0 };
    c.sum += d;
    c.n += 1;
    clusters.set(originOf(v), c);
  }
  const list = [...clusters.values()];
  const n = pairsV.length;
  if (!n) {
    return {
      n: 0,
      clusters: 0,
      baseBrier: null,
      variantBrier: null,
      meanDiff: null,
      lo: null,
      hi: null,
    };
  }
  const meanDiff = list.reduce((s, c) => s + c.sum, 0) / n;
  const rand = seededRandom(opts.seed);
  const draws: number[] = [];
  for (let it = 0; it < opts.iterations; it++) {
    let sum = 0;
    let cnt = 0;
    for (let j = 0; j < list.length; j++) {
      const c = list[Math.floor(rand() * list.length)]!;
      sum += c.sum;
      cnt += c.n;
    }
    draws.push(sum / cnt);
  }
  draws.sort((a, b) => a - b);
  const tail = (1 - opts.interval) / 2;
  const at = (q: number) => draws[Math.min(draws.length - 1, Math.floor(q * draws.length))]!;
  return {
    n,
    clusters: list.length,
    baseBrier: brier(pairsB),
    variantBrier: brier(pairsV),
    meanDiff,
    lo: at(tail),
    hi: at(1 - tail),
  };
}

export interface VariantVerdict {
  ships: boolean;
  reasons: string[];
}

/**
 * The Plans/7 §5 rule on holdout comparisons against the base: Q3 and Q4 both improve, the
 * Q3 + Q4 interval lies entirely below 0, and neither Q1 nor Q2 is worse by more than its
 * interval's half-width.
 */
export function verdict(
  byQuestion: Record<ForecastQuestion, PairedComparison>,
  touch: PairedComparison,
): VariantVerdict {
  const reasons: string[] = [];
  for (const q of ['q3', 'q4'] as const) {
    const d = byQuestion[q].meanDiff;
    if (d === null || !(d < 0)) reasons.push(`${q.toUpperCase()} not better`);
  }
  if (touch.hi === null || !(touch.hi < 0)) reasons.push('Q3+Q4 interval reaches 0 or above');
  for (const q of ['q1', 'q2'] as const) {
    const c = byQuestion[q];
    if (c.meanDiff === null || c.lo === null || c.hi === null) continue;
    if (c.meanDiff > (c.hi - c.lo) / 2) reasons.push(`${q.toUpperCase()} worse beyond noise`);
  }
  return { ships: reasons.length === 0, reasons };
}
