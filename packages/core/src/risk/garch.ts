// GARCH(1,1) volatility: fit, conditional variances, multi-step forecast and the expected move
// (Plans/3 - Phase 5 Risk Toolkit Design.md §1).
//
//   e_t = r_t − μ,   σ²_t = ω + α e²_{t−1} + β σ²_{t−1},   ω = (1 − α − β) · v  (variance targeting)
//
// Fitted by Gaussian quasi-maximum likelihood (consistent even for fat-tailed returns) with a
// Nelder–Mead search over two unconstrained parameters. All volatilities here are per bar.

import { GARCH } from '@tcc/config/risk';
import { closeToCloseVol } from '../indicators/volatility';
import { mean, variance } from './distributions';

export interface GarchFit {
  mu: number; // Mean per-bar log return
  omega: number;
  alpha: number;
  beta: number;
  persistence: number; // α + β
  /** Unconditional (long-run) variance per bar: the sample variance, by variance targeting. */
  longRunVariance: number;
  logLikelihood: number;
  iterations: number;
}

/** Per-bar log returns of `close` (length n − 1). */
export function logReturnSeries(close: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < close.length; i++) out.push(Math.log(close[i]! / close[i - 1]!));
  return out;
}

const logistic = (x: number) => 1 / (1 + Math.exp(-x));
const logit = (p: number) => Math.log(p / (1 - p));

function unpack(theta: readonly number[]): { alpha: number; beta: number } {
  const p = logistic(theta[0]!) * GARCH.maxPersistence;
  const share = logistic(theta[1]!);
  return { alpha: p * share, beta: p * (1 - share) };
}

/** Conditional variances σ²_t for t = 0…n−1 (σ²_0 = v), given demeaned returns `e`. */
export function garchVariances(
  e: readonly number[],
  omega: number,
  alpha: number,
  beta: number,
  v: number,
): number[] {
  const s2 = new Array<number>(e.length);
  let prev = v;
  for (let t = 0; t < e.length; t++) {
    s2[t] = t === 0 ? v : omega + alpha * e[t - 1]! ** 2 + beta * prev;
    prev = s2[t]!;
  }
  return s2;
}

/** Gaussian log-likelihood without its constant: −½ Σ (ln σ²_t + e²_t / σ²_t). */
function logLik(e: readonly number[], alpha: number, beta: number, v: number): number {
  const omega = (1 - alpha - beta) * v;
  let ll = 0;
  let s2 = v;
  for (let t = 0; t < e.length; t++) {
    if (t > 0) s2 = omega + alpha * e[t - 1]! ** 2 + beta * s2;
    if (!(s2 > 0)) return -Infinity;
    ll -= 0.5 * (Math.log(s2) + (e[t]! * e[t]!) / s2);
  }
  return ll;
}

/** Nelder–Mead minimizer (standard coefficients). */
function nelderMead(
  f: (x: number[]) => number,
  start: number[],
  step: number,
  maxIter: number,
  tol: number,
): { x: number[]; fx: number; iterations: number } {
  const dim = start.length;
  let simplex = [start, ...start.map((_, i) => start.map((v, j) => (i === j ? v + step : v)))];
  let values = simplex.map(f);
  let iter = 0;
  for (; iter < maxIter; iter++) {
    const order = values.map((_, i) => i).sort((a, b) => values[a]! - values[b]!);
    simplex = order.map((i) => simplex[i]!);
    values = order.map((i) => values[i]!);
    if (Math.abs(values[dim]! - values[0]!) < tol) break;
    const centroid = Array.from(
      { length: dim },
      (_, j) => simplex.slice(0, dim).reduce((s, p) => s + p[j]!, 0) / dim,
    );
    const worst = simplex[dim]!;
    const at = (t: number) => centroid.map((c, j) => c + t * (worst[j]! - c));
    const reflected = at(-1);
    const fr = f(reflected);
    if (fr < values[0]!) {
      const expanded = at(-2);
      const fe = f(expanded);
      if (fe < fr) {
        simplex[dim] = expanded;
        values[dim] = fe;
      } else {
        simplex[dim] = reflected;
        values[dim] = fr;
      }
    } else if (fr < values[dim - 1]!) {
      simplex[dim] = reflected;
      values[dim] = fr;
    } else {
      const contracted = fr < values[dim]! ? at(-0.5) : at(0.5);
      const fc = f(contracted);
      if (fc < Math.min(fr, values[dim]!)) {
        simplex[dim] = contracted;
        values[dim] = fc;
      } else {
        const best = simplex[0]!;
        for (let i = 1; i <= dim; i++) {
          simplex[i] = simplex[i]!.map((v, j) => best[j]! + 0.5 * (v - best[j]!));
          values[i] = f(simplex[i]!);
        }
      }
    }
  }
  const bestIndex = values.indexOf(Math.min(...values));
  return { x: simplex[bestIndex]!, fx: values[bestIndex]!, iterations: iter };
}

/**
 * Fit GARCH(1,1) to per-bar log returns. Null when there are too few returns, no variance, or
 * the fit is degenerate (persistence at the cap: volatility behaves like a random walk, and the
 * model's long-run variance is meaningless).
 */
export function fitGarch(returns: readonly number[]): GarchFit | null {
  const r = returns.filter(Number.isFinite);
  if (r.length < GARCH.minReturns) return null;
  const mu = mean(r);
  const v = variance(r);
  if (!(v > GARCH.minVariance)) return null;
  const e = r.map((x) => x - mu);
  const p0 = GARCH.start.alpha + GARCH.start.beta;
  const start = [logit(p0 / GARCH.maxPersistence), logit(GARCH.start.alpha / p0)];
  const { x, fx, iterations } = nelderMead(
    (theta) => {
      const { alpha, beta } = unpack(theta);
      const ll = logLik(e, alpha, beta, v);
      return Number.isFinite(ll) ? -ll : Number.MAX_VALUE;
    },
    start,
    1,
    GARCH.maxIterations,
    GARCH.tolerance,
  );
  const { alpha, beta } = unpack(x);
  const persistence = alpha + beta;
  if (!Number.isFinite(fx) || persistence >= GARCH.maxPersistence * (1 - 1e-6)) return null;
  return {
    mu,
    omega: (1 - persistence) * v,
    alpha,
    beta,
    persistence,
    longRunVariance: v,
    logLikelihood: -fx,
    iterations,
  };
}

export interface GarchState {
  fit: GarchFit;
  /** Conditional variance of each return (same length as the returns). */
  variances: number[];
  /** Variance forecast for the next bar. */
  nextVariance: number;
  /** Standardized residuals e_t / σ_t (for filtered historical simulation). */
  residuals: number[];
}

/** Run a fitted model over its returns: conditional variances, residuals and the next variance. */
export function garchState(returns: readonly number[], fit: GarchFit): GarchState {
  const e = returns.map((x) => x - fit.mu);
  const variances = garchVariances(e, fit.omega, fit.alpha, fit.beta, fit.longRunVariance);
  const last = e.length - 1;
  const nextVariance = fit.omega + fit.alpha * e[last]! ** 2 + fit.beta * variances[last]!;
  return {
    fit,
    variances,
    nextVariance,
    residuals: e.map((x, t) => x / Math.sqrt(variances[t]!)),
  };
}

/**
 * Variance of each of the next `horizon` bars and their sum (the variance of the h-bar log
 * return): σ²_{T+k} = v + (α + β)^{k−1} (σ²_{T+1} − v).
 */
export function garchForecast(
  fit: GarchFit,
  nextVariance: number,
  horizon: number,
): { perBar: number[]; cumulative: number } {
  const perBar: number[] = [];
  let cumulative = 0;
  for (let k = 1; k <= horizon; k++) {
    const s2 =
      fit.longRunVariance + fit.persistence ** (k - 1) * (nextVariance - fit.longRunVariance);
    perBar.push(s2);
    cumulative += s2;
  }
  return { perBar, cumulative };
}

export interface ExpectedMove {
  /** One-sigma log move over the horizon (≈ a fraction of price). */
  sigma: number;
  method: 'garch' | 'realized';
}

/**
 * The one-sigma move over the next `horizon` bars: GARCH(1,1) forecast, or realized
 * close-to-close volatility over `realizedBars` × √horizon when GARCH can't be fitted. Used by
 * the score snapshot (Screener) and the Risk panel, so both show the same number.
 */
export function expectedMove(
  close: readonly number[],
  horizon: number,
  realizedBars: number,
): ExpectedMove {
  const returns = logReturnSeries(close);
  const fit = fitGarch(returns);
  if (fit) {
    const state = garchState(returns, fit);
    return {
      sigma: Math.sqrt(garchForecast(fit, state.nextVariance, horizon).cumulative),
      method: 'garch',
    };
  }
  const realized = closeToCloseVol(close, realizedBars)[close.length - 1] ?? NaN;
  return { sigma: realized * Math.sqrt(horizon), method: 'realized' };
}
