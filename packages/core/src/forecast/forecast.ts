// The Forecast Tool's entry point (Plans/5): one call answers Q1–Q4 for a pair of levels from the
// asset's bars, running the closed-form, Monte Carlo, filtered-historical and analog models and
// blending them.
import { FORECAST, FORECAST_MODELS, type ForecastModelId } from '@tcc/config/forecast';
import { INTERVAL_SECONDS, type CandleInterval } from '@tcc/config/timeframes';
import { atr } from '../indicators/volatility';
import { quantileSorted } from '../risk/distributions';
import type { Candle } from '../types';
import { analogModel } from './analog';
import { addCdfs, blendResults, confidenceOf, headlineOf, summarize, timeQuantiles } from './blend';
import { closedFormModel } from './closed-form';
import { prepareFit, rangeRatio } from './fit';
import { simulatePaths } from './simulate';
import { futureStepOffsets, sessionPattern } from './time';
import type { ForecastModelEntry, ForecastRequest, ForecastResult, ModelResult } from './types';

export type ForecastFailure = 'levels' | 'insufficientData' | 'horizon' | 'noSession';

export type ForecastOutcomeResult =
  { ok: true; result: ForecastResult } | { ok: false; reason: ForecastFailure };

export interface ForecastInput {
  bars: readonly Candle[];
  interval: CandleInterval;
  request: ForecastRequest;
  /** Now (ms); the last bar's close is the spot price. */
  nowMs: number;
  paths?: number;
  seed: number;
  /** Skip the fan / histograms (calibration harness). */
  lean?: boolean;
  /** Range adjustment of touches on or off; default FORECAST.rangeAdjust.enabled (experiments). */
  rangeAdjust?: boolean;
}

/** Are the levels valid for the question, given the spot price? */
export function levelsValid(request: ForecastRequest, spot: number): boolean {
  const { question: q, lower: L, upper: U } = request;
  const pos = (x: number | null): x is number => x !== null && Number.isFinite(x) && x > 0;
  if (q === 'q1' || q === 'q4') return pos(L) && pos(U) && L < spot && spot < U;
  if (q === 'q2') return pos(L) && pos(U) && L < U;
  // Q3: exactly one target, on its own side of the spot.
  if (L !== null && U !== null) return false;
  return (pos(L) && L < spot) || (pos(U) && U > spot);
}

/** Evenly spaced step indices for the fan chart. */
function checkpointIndices(H: number): number[] {
  const C = Math.min(FORECAST.fanCheckpoints, H);
  const out: number[] = [];
  for (let i = 0; i < C; i++) out.push(Math.round(((i + 1) * H) / C) - 1);
  return [...new Set(out)];
}

export function forecast(input: ForecastInput): ForecastOutcomeResult {
  const started = Date.now();
  const { bars, interval, request } = input;
  if (bars.length < FORECAST.minBars) return { ok: false, reason: 'insufficientData' };
  const spot = bars[bars.length - 1]!.close;
  if (!levelsValid(request, spot)) return { ok: false, reason: 'levels' };
  if (request.horizonMs < FORECAST.minHorizonMs || request.horizonMs > FORECAST.maxHorizonMs)
    return { ok: false, reason: 'horizon' };

  const intervalMs = INTERVAL_SECONDS[interval] * 1000;
  const pattern = sessionPattern(
    bars.map((b) => b.ts),
    intervalMs,
  );
  const stepMs = futureStepOffsets(input.nowMs, intervalMs, request.horizonMs, pattern);
  const H = stepMs.length;
  if (H === 0) return { ok: false, reason: 'noSession' };
  if (H > FORECAST.maxSteps) return { ok: false, reason: 'horizon' };

  const fit = prepareFit(bars, interval, stepMs, input.nowMs);
  if (!fit) return { ok: false, reason: 'insufficientData' };
  const lo = request.lower === null ? null : Math.log(request.lower / spot);
  const up = request.upper === null ? null : Math.log(request.upper / spot);
  const paths = input.paths ?? FORECAST.paths;
  const checkpoints = input.lean ? [] : checkpointIndices(H);

  const kappa = (input.rangeAdjust ?? FORECAST.rangeAdjust.enabled) ? rangeRatio(bars) : null;
  const touchScale = kappa ?? 1;

  // --- Models ------------------------------------------------------------------------------
  const closed = closedFormModel({
    lo,
    up,
    stepVariance: fit.stepVariance,
    drift: fit.drift,
    touchScale,
  });
  const sim = (seed: number, innovations: Parameters<typeof simulatePaths>[0]['innovations']) =>
    simulatePaths({
      paths,
      seed,
      drift: fit.drift,
      omega: fit.omega,
      alpha: fit.alpha,
      beta: fit.beta,
      nextVariance: fit.nextVariance,
      stepFactors: fit.stepFactors,
      innovations,
      lo,
      up,
      checkpoints,
      touchScale,
    });
  const mc = sim(input.seed, { kind: 't', nu: fit.nu });
  const fhs = sim(input.seed + 1, { kind: 'bootstrap', pool: fit.residuals });
  const analog = analogModel({ bars, lo, up, steps: H });

  const results: Record<ForecastModelId, ModelResult | null> = {
    closedForm: closed,
    monteCarlo: mc.result,
    fhs: fhs.result,
    analog: analog?.result ?? null,
  };
  const rawWeight = (id: ForecastModelId) => {
    if (!results[id]) return 0;
    if (id !== 'analog' || !analog) return FORECAST.weights[id];
    const effective = analog.samples / H;
    return FORECAST.weights.analog * Math.min(1, effective / FORECAST.analog.fullWeightEffective);
  };
  const totalWeight = FORECAST_MODELS.reduce((s, id) => s + rawWeight(id), 0);
  const models: ForecastModelEntry[] = FORECAST_MODELS.map((id) => {
    const r = results[id];
    return {
      id,
      weight: r ? rawWeight(id) / totalWeight : 0,
      summary: r ? summarize(r) : null,
      note: r ? null : 'insufficientHistory',
      ...(id === 'analog' && analog ? { samples: analog.samples } : {}),
    };
  });
  const blended = blendResults(
    FORECAST_MODELS.filter((id) => results[id]).map((id) => ({
      result: results[id]!,
      weight: rawWeight(id),
    })),
  );
  const blend = summarize(blended);
  const headline = headlineOf(request.question, request, blend);
  const confidence = confidenceOf(
    models.map((m) => ({
      headline: m.summary ? headlineOf(request.question, request, m.summary) : 0,
      weight: m.weight,
    })),
  );
  const times = {
    lower: timeQuantiles(blended.touchLowerCdf, stepMs),
    upper: timeQuantiles(blended.touchUpperCdf, stepMs),
    either: timeQuantiles(addCdfs(blended.firstLowerCdf, blended.firstUpperCdf), stepMs),
  };

  // --- Distribution views (pooled simulation paths) ------------------------------------------
  const pooledTerminal = new Float64Array(mc.terminal.length + fhs.terminal.length);
  pooledTerminal.set(mc.terminal);
  pooledTerminal.set(fhs.terminal, mc.terminal.length);
  pooledTerminal.sort();
  const tq = (p: number) =>
    spot * Math.exp(quantileSorted(pooledTerminal as unknown as number[], p));
  const stops = { low: tq(FORECAST.stopQuantiles.low), high: tq(FORECAST.stopQuantiles.high) };

  let fan: ForecastResult['fan'] = { t: [], quantiles: [...FORECAST.fanQuantiles], bands: [] };
  let terminal: ForecastResult['terminal'] = { edges: [], probs: [] };
  let hitTimes: ForecastResult['hitTimes'] = { edges: [], lower: [], upper: [] };
  if (!input.lean) {
    const C = checkpoints.length;
    const column = new Float64Array(paths * 2);
    const bands = FORECAST.fanQuantiles.map(() => new Array<number>(C));
    for (let c = 0; c < C; c++) {
      for (let p = 0; p < paths; p++) {
        column[p] = mc.checkpoints[p * C + c]!;
        column[paths + p] = fhs.checkpoints[p * C + c]!;
      }
      column.sort();
      FORECAST.fanQuantiles.forEach((q, i) => {
        bands[i]![c] = spot * Math.exp(quantileSorted(column as unknown as number[], q));
      });
    }
    fan = { t: checkpoints.map((k) => stepMs[k]!), quantiles: [...FORECAST.fanQuantiles], bands };

    const bins = FORECAST.histogramBins;
    const lo0 = quantileSorted(pooledTerminal as unknown as number[], 0.005);
    const hi0 = quantileSorted(pooledTerminal as unknown as number[], 0.995);
    const width = (hi0 - lo0) / bins || 1e-9;
    const counts = new Array<number>(bins).fill(0);
    for (const x of pooledTerminal) {
      counts[Math.min(bins - 1, Math.max(0, Math.floor((x - lo0) / width)))]! += 1;
    }
    terminal = {
      edges: Array.from({ length: bins + 1 }, (_, i) => spot * Math.exp(lo0 + i * width)),
      probs: counts.map((c) => c / pooledTerminal.length),
    };

    // Time to the question's event: first exit (Q1/Q4) or the target's touch (Q3).
    const q3 = request.question === 'q3';
    const lowerCdf = q3 ? blended.touchLowerCdf : blended.firstLowerCdf;
    const upperCdf = q3 ? blended.touchUpperCdf : blended.firstUpperCdf;
    const span = stepMs[H - 1]!;
    const tBins = Math.min(bins, H);
    const edges = Array.from({ length: tBins + 1 }, (_, i) => (i * span) / tBins);
    const lower = new Array<number>(tBins).fill(0);
    const upper = new Array<number>(tBins).fill(0);
    for (let k = 0; k < H; k++) {
      const b = Math.min(tBins - 1, Math.floor((stepMs[k]! / span) * tBins - 1e-9));
      lower[b]! += lowerCdf[k]! - (k ? lowerCdf[k - 1]! : 0);
      upper[b]! += upperCdf[k]! - (k ? upperCdf[k - 1]! : 0);
    }
    hitTimes = request.question === 'q2' ? hitTimes : { edges, lower, upper };
  }

  const atrSeries = atr(
    bars.map((b) => b.high),
    bars.map((b) => b.low),
    bars.map((b) => b.close),
    FORECAST.analog.atrPeriod,
  );
  const atrNow = atrSeries[atrSeries.length - 1];
  const sigmaHorizon = Math.sqrt(fit.stepVariance.reduce((s, v) => s + v, 0));
  return {
    ok: true,
    result: {
      request,
      inputs: {
        spot,
        interval,
        steps: H,
        barsUsed: bars.length,
        sigmaBar: Math.sqrt(fit.stepVariance[0] ?? 0),
        sigmaHorizon,
        drift: fit.drift,
        garch: fit.garch
          ? { alpha: fit.garch.alpha, beta: fit.garch.beta, persistence: fit.garch.persistence }
          : null,
        nu: fit.nu,
        seasonality: !!fit.seasonality,
        atr: atrNow !== undefined && Number.isFinite(atrNow) ? atrNow : null,
        rangeRatio: kappa,
      },
      blend,
      models,
      confidence,
      headline,
      times,
      fan,
      terminal,
      hitTimes,
      stops,
      stepMs,
      computedMs: Date.now() - started,
    },
  };
}
