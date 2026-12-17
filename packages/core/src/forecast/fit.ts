// Fitting shared by the forecast models (Plans/5 §2): time-of-day volatility seasonality, GARCH(1,1)
// on deseasonalized returns (Phase 5's fitGarch), the forecast variance of each future step, the
// standardized residuals (for filtered historical simulation) and Student-t degrees of freedom.
import { FORECAST } from '@tcc/config/forecast';
import { INTERVAL_SECONDS, type CandleInterval } from '@tcc/config/timeframes';
import { mean, variance } from '../risk/distributions';
import { fitGarch, garchForecast, garchState, logReturnSeries } from '../risk/garch';
import type { Candle } from '../types';

const DAY_MS = 86_400_000;

export interface Seasonality {
  bucketMs: number;
  /** Volatility factor per time-of-day bucket (root-mean-square 1 over the sample). */
  factors: number[];
}

/** Bucket of a time of day (UTC). */
export function bucketOf(t: number, bucketMs: number): number {
  return Math.floor((((t % DAY_MS) + DAY_MS) % DAY_MS) / bucketMs);
}

/**
 * Time-of-day volatility factors: √(bucket mean square ÷ overall mean square), each bucket shrunk
 * toward 1 by `shrinkObservations`, clamped, then rescaled so the sample's mean square factor is 1.
 */
export function seasonalFactors(
  times: readonly number[],
  returns: readonly number[],
  bucketMs: number,
): Seasonality {
  const n = Math.round(DAY_MS / bucketMs);
  const sum = new Array<number>(n).fill(0);
  const count = new Array<number>(n).fill(0);
  let total = 0;
  for (let i = 0; i < returns.length; i++) {
    const b = bucketOf(times[i]!, bucketMs);
    const r2 = returns[i]! ** 2;
    sum[b]! += r2;
    count[b]!++;
    total += r2;
  }
  const overall = returns.length ? total / returns.length : 0;
  const { shrinkObservations: k, minFactor, maxFactor } = FORECAST.seasonality;
  let factors = sum.map((s, b) => {
    if (!(overall > 0)) return 1;
    const shrunk = (s + k * overall) / (count[b]! + k);
    return Math.min(maxFactor, Math.max(minFactor, Math.sqrt(shrunk / overall)));
  });
  // Normalize: mean of factor² over the observations = 1, so deseasonalizing keeps the variance.
  let ms = 0;
  for (const t of times) ms += factors[bucketOf(t, bucketMs)]! ** 2;
  ms = times.length ? ms / times.length : 1;
  if (ms > 0) factors = factors.map((f) => f / Math.sqrt(ms));
  return { bucketMs, factors };
}

/**
 * Student-t degrees of freedom from the excess kurtosis κ of standardized residuals
 * (ν = 4 + 6/κ); null when the tails are close enough to normal.
 */
export function estimateNu(residuals: readonly number[]): number | null {
  const m = mean(residuals);
  let m2 = 0;
  let m4 = 0;
  for (const x of residuals) {
    const d = (x - m) ** 2;
    m2 += d;
    m4 += d * d;
  }
  m2 /= residuals.length;
  m4 /= residuals.length;
  const kappa = m4 / (m2 * m2) - 3;
  const { minNu, maxNu } = FORECAST.studentT;
  if (!(kappa > 6 / (maxNu - 4))) return null;
  return Math.min(maxNu, Math.max(minNu, 4 + 6 / kappa));
}

/**
 * Range ratio κ (Plans/7 §4.1): Parkinson variance mean((ln H/L)²) / (4 ln 2) over close-to-close
 * variance mean(r²) of the same bars. 1 for a Brownian path; above 1 when bars wick further than
 * their closes imply. Shrunk toward 1 by n ÷ (n + shrinkObservations), then clamped.
 */
export function rangeRatio(bars: readonly Candle[]): number {
  const c = FORECAST.rangeAdjust;
  let hl = 0;
  let rr = 0;
  let n = 0;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i]!;
    const prev = bars[i - 1]!.close;
    if (!(b.high > 0 && b.low > 0 && prev > 0 && b.close > 0)) continue;
    hl += Math.log(b.high / b.low) ** 2;
    rr += Math.log(b.close / prev) ** 2;
    n++;
  }
  if (!n || !(rr > 0)) return 1;
  const raw = hl / (4 * Math.LN2) / rr;
  const w = n / (n + c.shrinkObservations);
  return Math.min(c.max, Math.max(c.min, 1 + w * (raw - 1)));
}

export interface ForecastFit {
  /** Log returns (length bars − 1). */
  returns: number[];
  seasonality: Seasonality | null;
  garch: { omega: number; alpha: number; beta: number; persistence: number } | null;
  /** Deseasonalized variance of the next bar. */
  nextVariance: number;
  /** GARCH recursion parameters for simulation (constant variance when GARCH failed). */
  omega: number;
  alpha: number;
  beta: number;
  /** Standardized residuals: zero mean, unit variance (bootstrap pool). */
  residuals: number[];
  nu: number | null;
  /** Per-step seasonal factor and forecast variance (log, seasonal) of the future steps. */
  stepFactors: number[];
  stepVariance: number[];
  drift: number;
}

/**
 * Fit everything the models need from `bars` (oldest first) for future steps closing at
 * `nowMs + stepOffsets[k]`.
 */
export function prepareFit(
  bars: readonly Candle[],
  interval: CandleInterval,
  stepOffsets: readonly number[],
  nowMs: number,
): ForecastFit | null {
  const intervalMs = INTERVAL_SECONDS[interval] * 1000;
  const returns = logReturnSeries(bars.map((b) => b.close)).map((r) =>
    Number.isFinite(r) ? r : 0,
  );
  if (returns.length < 2) return null;
  const times = bars.slice(1).map((b) => b.ts + intervalMs / 2);

  const bucketMinutes = FORECAST.seasonality.enabled
    ? FORECAST.seasonality.bucketMinutes[interval]
    : undefined;
  const seasonality = bucketMinutes
    ? seasonalFactors(times, returns, bucketMinutes * 60_000)
    : null;
  const factorAt = (t: number) =>
    seasonality ? seasonality.factors[bucketOf(t, seasonality.bucketMs)]! : 1;
  const deseasonalized = returns.map((r, i) => r / factorAt(times[i]!));

  const H = stepOffsets.length;
  const stepFactors = stepOffsets.map((o) => factorAt(nowMs + o - intervalMs / 2));
  const fit = fitGarch(deseasonalized);
  let nextVariance: number;
  let omega: number;
  let alpha = 0;
  let beta = 0;
  let residuals: number[];
  let perBar: number[];
  if (fit) {
    const state = garchState(deseasonalized, fit);
    nextVariance = state.nextVariance;
    omega = fit.omega;
    alpha = fit.alpha;
    beta = fit.beta;
    residuals = state.residuals;
    perBar = garchForecast(fit, nextVariance, H).perBar;
  } else {
    const v = variance(deseasonalized);
    if (!(v > 0)) return null;
    const mu = mean(deseasonalized);
    nextVariance = v;
    omega = v;
    residuals = deseasonalized.map((x) => (x - mu) / Math.sqrt(v));
    perBar = new Array<number>(H).fill(v);
  }
  // Exact zero mean / unit variance for the bootstrap pool.
  const rm = mean(residuals);
  const rs = Math.sqrt(variance(residuals)) || 1;
  residuals = residuals.map((x) => (x - rm) / rs);

  return {
    returns,
    seasonality,
    garch: fit
      ? { omega: fit.omega, alpha: fit.alpha, beta: fit.beta, persistence: fit.persistence }
      : null,
    nextVariance,
    omega,
    alpha,
    beta,
    residuals,
    nu: estimateNu(residuals),
    stepFactors,
    stepVariance: perBar.map((v, k) => v * stepFactors[k]! ** 2),
    drift: FORECAST.driftShrink * mean(returns),
  };
}
