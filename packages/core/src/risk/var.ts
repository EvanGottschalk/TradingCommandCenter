// Value at Risk and Conditional VaR (expected shortfall) over an h-bar horizon, three ways.
// All results are positive loss fractions of the position's value (0.03 = a 3% loss) for a long
// position. A short loses on the right tail; the Risk panel's sizer estimates that separately.

import { GARCH } from '@tcc/config/risk';
import {
  mean,
  normalCdf,
  normalInv,
  normalPdf,
  quantileSorted,
  seededRandom,
} from './distributions';
import type { GarchState } from './garch';

export interface VarResult {
  var: number;
  cvar: number;
}

/** Overlapping h-bar simple returns: close[i + h] / close[i] − 1. */
export function horizonReturns(close: readonly number[], horizon: number): number[] {
  const out: number[] = [];
  for (let i = 0; i + horizon < close.length; i++) out.push(close[i + horizon]! / close[i]! - 1);
  return out;
}

/** VaR and CVaR from a sample of simple returns at `confidence` (e.g. 0.95). */
export function empiricalVaR(returns: readonly number[], confidence: number): VarResult | null {
  const r = returns.filter(Number.isFinite);
  if (!r.length) return null;
  const sorted = [...r].sort((a, b) => a - b);
  const q = quantileSorted(sorted, 1 - confidence);
  const tail = sorted.filter((x) => x <= q);
  return { var: Math.max(0, -q), cvar: Math.max(0, -mean(tail.length ? tail : [q])) };
}

/** Historical VaR: the empirical distribution of overlapping h-bar returns. */
export function historicalVaR(
  close: readonly number[],
  horizon: number,
  confidence: number,
): VarResult | null {
  return empiricalVaR(horizonReturns(close, horizon), confidence);
}

/**
 * Parametric VaR: the h-bar log return is normal with mean 0 and standard deviation `sigma`
 * (GARCH cumulative, or realized × √h). Loss = 1 − e^X, so with q = −zσ:
 *   VaR = 1 − e^q,   CVaR = 1 − E[e^X | X ≤ q] = 1 − e^{σ²/2} Φ(q/σ − σ) / (1 − c).
 * The mean is set to zero: over hours to days it is small and too noisy to estimate.
 */
export function parametricVaR(sigma: number, confidence: number): VarResult | null {
  if (!(sigma > 0)) return null;
  const tail = 1 - confidence;
  const q = normalInv(tail) * sigma;
  return {
    var: 1 - Math.exp(q),
    cvar: 1 - (Math.exp((sigma * sigma) / 2) * normalCdf(q / sigma - sigma)) / tail,
  };
}

/** For small σ, normal CVaR of the log return ≈ σ φ(z) / (1 − c) (used by tests). */
export function normalCvarApprox(sigma: number, confidence: number): number {
  return (sigma * normalPdf(normalInv(confidence))) / (1 - confidence);
}

/**
 * Filtered historical simulation: simulate `paths` h-bar paths from the fitted GARCH model,
 * drawing standardized residuals from the model's own history (so the tail shape is
 * empirical) and letting the variance evolve with each draw. Uses a fixed seed: the same
 * inputs always give the same answer.
 */
export function filteredHistoricalVaR(
  state: GarchState,
  horizon: number,
  confidences: readonly number[],
  paths: number = GARCH.fhsPaths,
  seed: number = GARCH.fhsSeed,
): (VarResult | null)[] {
  const z = state.residuals.filter(Number.isFinite);
  if (!z.length) return confidences.map(() => null);
  const { omega, alpha, beta } = state.fit;
  const rand = seededRandom(seed);
  const outcomes = new Array<number>(paths);
  for (let p = 0; p < paths; p++) {
    let s2 = state.nextVariance;
    let total = 0;
    for (let k = 0; k < horizon; k++) {
      const e = Math.sqrt(s2) * z[Math.floor(rand() * z.length)]!;
      total += e; // Zero mean, as in the parametric method
      s2 = omega + alpha * e * e + beta * s2;
    }
    outcomes[p] = Math.exp(total) - 1;
  }
  return confidences.map((c) => empiricalVaR(outcomes, c));
}
