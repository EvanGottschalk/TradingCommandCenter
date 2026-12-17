// Calibration (Plans/5 §3): Brier score, reliability bins, and the backtest harness. At past origins
// it asks the four questions using only earlier bars, then scores them on the real bars after.
import {
  FORECAST,
  FORECAST_CALIBRATION,
  FORECAST_MODELS,
  FORECAST_QUESTIONS,
  type ForecastModelId,
  type ForecastQuestion,
} from '@tcc/config/forecast';
import { INTERVAL_SECONDS, type CandleInterval } from '@tcc/config/timeframes';
import { seededRandom } from '../risk/distributions';
import type { Candle } from '../types';
import { headlineOf } from './blend';
import { forecast } from './forecast';
import { scanWindow } from './outcome';
import type { ForecastOutcome, ForecastRequest, ModelSummary } from './types';

/** One scored forecast: predicted probability p of the headline event and what happened (0, ½, 1). */
export interface CalibrationRecord {
  question: ForecastQuestion;
  model: ForecastModelId | 'blend';
  interval: CandleInterval;
  p: number;
  y: number;
  /** When the forecast was made (the origin bar's close time), for time-ordered splits. */
  originTs?: number;
  symbol?: string;
  /** Model settings the forecast ran with (Plans/7): 'base' = today's, 'range' = κ on touches. */
  variant?: ForecastVariant;
  /** The analog model's sample sufficiency at this origin, 0–1 (0 = no analog); for re-blending. */
  analogFactor?: number;
}

export const FORECAST_VARIANTS = ['base', 'range'] as const;
export type ForecastVariant = (typeof FORECAST_VARIANTS)[number];

export interface ReliabilityBin {
  from: number;
  to: number;
  n: number;
  meanP: number | null;
  observed: number | null;
}

export function brier(pairs: readonly { p: number; y: number }[]): number | null {
  if (!pairs.length) return null;
  return pairs.reduce((s, r) => s + (r.p - r.y) ** 2, 0) / pairs.length;
}

/** Brier of always forecasting the sample's own frequency (the no-skill baseline). */
export function baseRateBrier(pairs: readonly { y: number }[]): number | null {
  if (!pairs.length) return null;
  const rate = pairs.reduce((s, r) => s + r.y, 0) / pairs.length;
  return pairs.reduce((s, r) => s + (rate - r.y) ** 2, 0) / pairs.length;
}

export function reliability(
  pairs: readonly { p: number; y: number }[],
  bins: number = FORECAST_CALIBRATION.reliabilityBins,
): ReliabilityBin[] {
  const out = Array.from({ length: bins }, (_, i) => ({
    from: i / bins,
    to: (i + 1) / bins,
    n: 0,
    sumP: 0,
    sumY: 0,
  }));
  for (const r of pairs) {
    const b = out[Math.min(bins - 1, Math.max(0, Math.floor(r.p * bins)))]!;
    b.n++;
    b.sumP += r.p;
    b.sumY += r.y;
  }
  return out.map((b) => ({
    from: b.from,
    to: b.to,
    n: b.n,
    meanP: b.n ? b.sumP / b.n : null,
    observed: b.n ? b.sumY / b.n : null,
  }));
}

/** The headline event's result for a question, from an outcome (null while still undecided). */
export function headlineOutcome(
  question: ForecastQuestion,
  request: Pick<ForecastRequest, 'lower' | 'upper'>,
  o: ForecastOutcome,
): number | null {
  switch (question) {
    case 'q1':
      if (o.first === 'upper') return 1;
      if (o.first === 'lower') return 0;
      if (o.first === 'both') return 0.5;
      return o.final ? 0 : null;
    case 'q2':
      return o.final && o.terminal !== null && request.upper !== null
        ? o.terminal >= request.upper
          ? 1
          : 0
        : null;
    case 'q3': {
      const touched = request.lower !== null ? o.touchedLower : o.touchedUpper;
      return touched ? 1 : o.final ? 0 : null;
    }
    case 'q4':
      return o.touchedLower || o.touchedUpper ? 1 : o.final ? 0 : null;
  }
}

export interface QuestionCalibration {
  n: number;
  baseRate: number | null;
  baseBrier: number | null;
  brier: Record<ForecastModelId | 'blend', number | null>;
  /** Blend Brier per interval. */
  byInterval: Partial<Record<CandleInterval, { n: number; brier: number | null }>>;
  reliability: ReliabilityBin[];
}

/** Forecast settings a report ran with (Plans/7 §6), so history stays readable across changes. */
export interface CalibrationSettings {
  rangeAdjust: boolean;
}

export interface CalibrationReport {
  createdAt: number;
  symbols: string[];
  records: number;
  questions: Record<ForecastQuestion, QuestionCalibration>;
  /** Missing on reports saved before Plan 7. */
  settings?: CalibrationSettings;
}

/** One row of the report history: blend and base-rate Brier per question. */
export interface CalibrationHistoryRow {
  createdAt: number;
  settings: CalibrationSettings | null;
  questions: Record<ForecastQuestion, { n: number; blend: number | null; base: number | null }>;
}

export function historyRow(report: CalibrationReport): CalibrationHistoryRow {
  const questions = {} as CalibrationHistoryRow['questions'];
  for (const q of FORECAST_QUESTIONS) {
    const c = report.questions[q];
    questions[q] = { n: c?.n ?? 0, blend: c?.brier.blend ?? null, base: c?.baseBrier ?? null };
  }
  return { createdAt: report.createdAt, settings: report.settings ?? null, questions };
}

export function summarizeCalibration(
  records: readonly CalibrationRecord[],
  symbols: readonly string[],
  createdAt: number,
): CalibrationReport {
  const questions = {} as Record<ForecastQuestion, QuestionCalibration>;
  for (const q of FORECAST_QUESTIONS) {
    const forQ = records.filter((r) => r.question === q);
    const blend = forQ.filter((r) => r.model === 'blend');
    const brierBy = {} as Record<ForecastModelId | 'blend', number | null>;
    for (const m of [...FORECAST_MODELS, 'blend'] as const) {
      brierBy[m] = brier(forQ.filter((r) => r.model === m));
    }
    const byInterval: QuestionCalibration['byInterval'] = {};
    for (const iv of new Set(blend.map((r) => r.interval))) {
      const rows = blend.filter((r) => r.interval === iv);
      byInterval[iv] = { n: rows.length, brier: brier(rows) };
    }
    questions[q] = {
      n: blend.length,
      baseRate: blend.length ? blend.reduce((s, r) => s + r.y, 0) / blend.length : null,
      baseBrier: baseRateBrier(blend),
      brier: brierBy,
      byInterval,
      reliability: reliability(blend),
    };
  }
  return {
    createdAt,
    symbols: [...symbols],
    records: records.length,
    questions,
    settings: { rangeAdjust: FORECAST.rangeAdjust.enabled },
  };
}

// ---------------------------------------------------------------------------------------------
// Recalibration experiment (Plans/6 §3.9): fit an isotonic map p → p' on the older half of the
// origins and score it on the newer half. Kept out of production unless the holdout improves.
// ---------------------------------------------------------------------------------------------

/** Monotone step map: `p` at or above `x[i]` (and below `x[i + 1]`) maps to `y[i]`. */
export interface IsotonicMap {
  x: number[];
  y: number[];
}

/** Isotonic regression of y on p (pool-adjacent-violators). */
export function fitIsotonic(pairs: readonly { p: number; y: number }[]): IsotonicMap {
  const sorted = [...pairs].sort((a, b) => a.p - b.p);
  const blocks: { x: number; sum: number; n: number }[] = [];
  for (const r of sorted) {
    const last = blocks[blocks.length - 1];
    if (last && last.x === r.p) {
      // Equal forecasts form one point before pooling.
      last.sum += r.y;
      last.n++;
    } else blocks.push({ x: r.p, sum: r.y, n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1]!;
      const a = blocks[blocks.length - 2]!;
      if (a.sum / a.n <= b.sum / b.n) break;
      blocks.splice(blocks.length - 2, 2, { x: a.x, sum: a.sum + b.sum, n: a.n + b.n });
    }
  }
  return { x: blocks.map((b) => b.x), y: blocks.map((b) => b.sum / b.n) };
}

export function applyIsotonic(map: IsotonicMap, p: number): number {
  if (!map.x.length) return p;
  let lo = 0;
  let hi = map.x.length - 1;
  if (p < map.x[0]!) return map.y[0]!;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (map.x[mid]! <= p) lo = mid;
    else hi = mid - 1;
  }
  return map.y[lo]!;
}

export interface HoldoutResult {
  question: ForecastQuestion;
  nFit: number;
  nHoldout: number;
  /** Holdout Brier of the blend as is, after the fitted map, and of the fit half's base rate. */
  rawBrier: number | null;
  recalibratedBrier: number | null;
  baseBrier: number | null;
}

/**
 * Split each question's blend records by time within each interval (older `fitShare` = fit, rest
 * = holdout), fit one isotonic map on the pooled fit part and score both versions on the holdout.
 */
export function holdoutExperiment(
  records: readonly CalibrationRecord[],
  questions: readonly ForecastQuestion[] = FORECAST_QUESTIONS,
  fitShare = 0.5,
): HoldoutResult[] {
  return questions.map((question) => {
    // Split within each interval (their origins span very different time ranges), then pool.
    const fit: CalibrationRecord[] = [];
    const hold: CalibrationRecord[] = [];
    const byInterval = new Map<CandleInterval, CalibrationRecord[]>();
    for (const r of records) {
      if (r.model !== 'blend' || r.question !== question || r.originTs === undefined) continue;
      const list = byInterval.get(r.interval) ?? [];
      list.push(r);
      byInterval.set(r.interval, list);
    }
    for (const rows of byInterval.values()) {
      rows.sort((a, b) => a.originTs! - b.originTs!);
      const cut = Math.floor(rows.length * fitShare);
      fit.push(...rows.slice(0, cut));
      hold.push(...rows.slice(cut));
    }
    const map = fitIsotonic(fit);
    const fitRate = fit.length ? fit.reduce((s, r) => s + r.y, 0) / fit.length : null;
    return {
      question,
      nFit: fit.length,
      nHoldout: hold.length,
      rawBrier: brier(hold),
      recalibratedBrier: brier(hold.map((r) => ({ p: applyIsotonic(map, r.p), y: r.y }))),
      baseBrier: fitRate === null ? null : brier(hold.map((r) => ({ p: fitRate, y: r.y }))),
    };
  });
}

export interface HarnessRun {
  bars: readonly Candle[];
  interval: CandleInterval;
  horizons: readonly number[];
  origins: number;
  fitBars: number;
  paths: number;
  seed: number;
  symbol?: string;
  /** Model settings to run at every origin (same levels and seeds); default ['base']. */
  variants?: readonly ForecastVariant[];
}

/**
 * Backtest one symbol on one interval. From the end of the history backwards, each origin steps
 * back by its own horizon, so no two outcome windows overlap. At origin i, the models see
 * bars[i − fitBars + 1 … i] only; the levels sit at ±k·σ_h (k drawn from
 * FORECAST_CALIBRATION.levelSigmas); the outcome is read from bars i + 1 … i + H.
 */
export function calibrationRecords(run: HarnessRun): CalibrationRecord[] {
  const { bars, interval } = run;
  const intervalMs = INTERVAL_SECONDS[interval] * 1000;
  const rand = seededRandom(run.seed);
  const out: CalibrationRecord[] = [];
  const variants = run.variants ?? ['base'];
  const horizonAt = (n: number) => run.horizons[n % run.horizons.length]!;
  let i = bars.length - 1 - horizonAt(0);
  let count = 0;
  while (count < run.origins && i - run.fitBars + 1 >= 0) {
    const H = horizonAt(count);
    const window = bars.slice(i - run.fitBars + 1, i + 1);
    const spot = window[window.length - 1]!.close;
    const nowMs = window[window.length - 1]!.ts + intervalMs;
    const sigmas = FORECAST_CALIBRATION.levelSigmas;
    const pick = () => sigmas[Math.floor(rand() * sigmas.length)]!;
    // A first lean run sizes the levels from σ_h.
    const probe = forecast({
      bars: window,
      interval,
      request: { question: 'q2', lower: spot * 0.5, upper: spot * 2, horizonMs: H * intervalMs },
      nowMs,
      paths: 1,
      seed: run.seed + count,
      lean: true,
    });
    if (probe.ok) {
      const sh = probe.result.inputs.sigmaHorizon;
      const lower = spot * Math.exp(-pick() * sh);
      const upper = spot * Math.exp(pick() * sh);
      const scan = scanWindow(bars, i, H, lower, upper);
      for (const variant of variants) {
        const res = forecast({
          bars: window,
          interval,
          request: { question: 'q1', lower, upper, horizonMs: H * intervalMs },
          nowMs,
          paths: run.paths,
          seed: run.seed + 1000 + count,
          lean: true,
          rangeAdjust: variant === 'range',
        });
        if (!res.ok) continue;
        const outcome: ForecastOutcome = {
          first: scan.first,
          firstMs: null,
          touchedLower: scan.touchLowerStep >= 0,
          touchedUpper: scan.touchUpperStep >= 0,
          touchLowerMs: null,
          touchUpperMs: null,
          terminal: bars[i + H]!.close,
          final: true,
        };
        // Q3 alternates between the lower and the upper level as its target.
        const q3Target = count % 2 === 0 ? { lower, upper: null } : { lower: null, upper };
        const analog = res.result.models.find((m) => m.id === 'analog');
        const analogFactor =
          analog?.summary && analog.samples
            ? Math.min(
                1,
                analog.samples / res.result.inputs.steps / FORECAST.analog.fullWeightEffective,
              )
            : 0;
        const entries: { model: ForecastModelId | 'blend'; s: ModelSummary }[] = [
          { model: 'blend', s: res.result.blend },
          ...res.result.models
            .filter((m) => m.summary && m.weight > 0)
            .map((m) => ({ model: m.id, s: m.summary! })),
        ];
        for (const q of FORECAST_QUESTIONS) {
          const req = q === 'q3' ? q3Target : { lower, upper };
          const y = headlineOutcome(q, req, outcome);
          if (y === null) continue;
          for (const e of entries) {
            out.push({
              question: q,
              model: e.model,
              interval,
              p: headlineOf(q, req, e.s),
              y,
              originTs: nowMs,
              ...(run.symbol ? { symbol: run.symbol } : {}),
              variant,
              analogFactor,
            });
          }
        }
      }
    }
    count++;
    i -= horizonAt(count); // The next (older) origin's window ends at bar i: no overlap.
  }
  return out;
}
