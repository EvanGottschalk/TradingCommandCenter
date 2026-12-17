// Closed-form model (Plans/5 §2.1): log price as Brownian motion run on the GARCH variance clock
// V(t) = Σ σ²_k (exact for a known volatility path), with drift m per unit of variance.
//
//   Touch of a level at distance d > 0:  T(d, m, v) = Φ((−d + m v)/√v) + e^{2md} Φ((−d − m v)/√v)
//   First exit of (−a, b), upper side, by v (method of images, w = a + b, d_j = b + 2jw):
//       P_up(v) = Σ_j sign(d_j) e^{m(b − |d_j|)} T(|d_j|, m, v)
//   and the same for the lower side with a and −m. With m = 0 and v → ∞, P_up → a / w, i.e.
//   ln(S/L) / ln(U/L) (Plan 1 §6.2).
import { normalCdf } from '../risk/distributions';
import type { ModelResult } from './types';

/** Probability that Brownian motion with drift m (per unit variance) touches +d by variance v. */
export function touchProbability(d: number, m: number, v: number): number {
  if (d <= 0) return 1;
  if (!(v > 0)) return 0;
  const s = Math.sqrt(v);
  const a = normalCdf((-d + m * v) / s);
  const bTerm = m === 0 ? normalCdf(-d / s) : Math.exp(2 * m * d) * normalCdf((-d - m * v) / s);
  return Math.min(1, a + (Number.isFinite(bTerm) ? bTerm : 0));
}

/** Probability of leaving (−a, b) through the upper side (+b) by variance v (a, b > 0). */
export function firstExitUpper(a: number, b: number, m: number, v: number): number {
  if (!(v > 0)) return 0;
  const w = a + b;
  const K = Math.min(4000, Math.ceil((8 * Math.sqrt(v) + w) / (2 * w)) + 1);
  let p = 0;
  for (let j = -K; j <= K; j++) {
    const d = b + 2 * j * w;
    const ad = Math.abs(d);
    const factor = m === 0 ? 1 : Math.exp(m * (b - ad));
    const term = Math.sign(d) * factor * touchProbability(ad, m, v);
    if (Number.isFinite(term)) p += term;
  }
  return Math.min(1, Math.max(0, p));
}

export interface ClosedFormInput {
  /** Signed log distances ln(L/S) and ln(U/S); null when the level isn't used. */
  lo: number | null;
  up: number | null;
  /** Forecast variance of each future step. */
  stepVariance: readonly number[];
  /** Drift per bar (log). */
  drift: number;
  /**
   * Range ratio κ (Plans/7 §4.1). The path here is continuous, so extra intrabar reach is
   * modelled as levels sitting closer for touches and first exits:
   *   δ = (√κ − 1) · √(π/8) · σ_bar   (√(π/8) σ = expected maximum of a one-bar Brownian bridge).
   * Terminal probabilities use the real levels. Default 1 (no shift).
   */
  touchScale?: number;
}

export function closedFormModel({
  lo,
  up,
  stepVariance,
  drift,
  touchScale = 1,
}: ClosedFormInput): ModelResult {
  const H = stepVariance.length;
  const V: number[] = [];
  let acc = 0;
  for (const v of stepVariance) V.push((acc += v));
  const total = V[H - 1] ?? 0;
  const m = total > 0 ? (drift * H) / total : 0;
  const delta =
    touchScale > 1 && H > 0
      ? (Math.sqrt(touchScale) - 1) * Math.sqrt(Math.PI / 8) * Math.sqrt(total / H)
      : 0;
  // Distances to the levels for touches (≤ 0 means already touched).
  const a = lo === null ? null : -lo - delta; // Down to the lower level
  const b = up === null ? null : up - delta;

  const touchLowerCdf = V.map((v) => (a === null ? 0 : touchProbability(a, -m, v)));
  const touchUpperCdf = V.map((v) => (b === null ? 0 : touchProbability(b, m, v)));
  let firstLowerCdf: number[];
  let firstUpperCdf: number[];
  if (a !== null && b !== null && a > 0 && b > 0) {
    firstUpperCdf = V.map((v) => firstExitUpper(a, b, m, v));
    firstLowerCdf = V.map((v) => firstExitUpper(b, a, -m, v));
    // Monotone and jointly ≤ 1 despite truncation/rounding.
    for (let k = 0; k < H; k++) {
      if (k > 0) {
        firstUpperCdf[k] = Math.max(firstUpperCdf[k]!, firstUpperCdf[k - 1]!);
        firstLowerCdf[k] = Math.max(firstLowerCdf[k]!, firstLowerCdf[k - 1]!);
      }
      const sum = firstUpperCdf[k]! + firstLowerCdf[k]!;
      if (sum > 1) {
        firstUpperCdf[k]! /= sum;
        firstLowerCdf[k]! /= sum;
      }
    }
  } else if (a !== null && b !== null && a <= 0 && b <= 0) {
    // Both levels within reach at once (only after a range shift): split the first exit.
    firstLowerCdf = V.map(() => 0.5);
    firstUpperCdf = V.map(() => 0.5);
  } else {
    // One level (or a level already crossed): first exit = touch of that level.
    firstLowerCdf = b !== null && b <= 0 ? V.map(() => 0) : touchLowerCdf.slice();
    firstUpperCdf = a !== null && a <= 0 ? V.map(() => 0) : touchUpperCdf.slice();
  }

  const mean = drift * H;
  const sd = Math.sqrt(total);
  const pBelow = lo === null ? 0 : sd > 0 ? normalCdf((lo - mean) / sd) : lo >= mean ? 1 : 0;
  const pAbove = up === null ? 0 : sd > 0 ? 1 - normalCdf((up - mean) / sd) : up <= mean ? 1 : 0;
  return { firstLowerCdf, firstUpperCdf, touchLowerCdf, touchUpperCdf, pBelow, pAbove };
}
