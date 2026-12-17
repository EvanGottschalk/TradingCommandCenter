// Path simulation for the Monte Carlo and filtered-historical models (Plans/5 §2.2–2.3).
//
//   σ²_{k+1} = ω + α e²_k + β σ²_k,   e_k = σ_k z_k,   r_k = μ + s_k e_k
//
// z is standardized Student-t (Monte Carlo) or a bootstrap draw of the asset's standardized
// residuals (FHS); s_k is the time-of-day factor. Between two closes a level can be crossed and
// recrossed inside the bar: each step applies the Brownian-bridge crossing probability
// exp(−2 (b − x₀)(b − x₁) / v_k), so intrabar touches aren't missed.
import { seededRandom } from '../risk/distributions';
import type { ModelResult } from './types';

export interface SimulationInput {
  paths: number;
  seed: number;
  drift: number;
  omega: number;
  alpha: number;
  beta: number;
  /** Deseasonalized variance of the first step. */
  nextVariance: number;
  stepFactors: readonly number[];
  /** Innovations: 't' (Student-t with nu; normal when nu is null) or 'bootstrap' (residuals). */
  innovations: { kind: 't'; nu: number | null } | { kind: 'bootstrap'; pool: readonly number[] };
  /** Signed log distances of the levels from spot (null = unused). */
  lo: number | null;
  up: number | null;
  /** Step indices (0-based) at which every path's log price is recorded (fan chart). */
  checkpoints: readonly number[];
  /** Range ratio κ (Plans/7 §4.1): scales the bridge variance of the crossing check. Default 1. */
  touchScale?: number;
}

/** Seed offset of the separate bridge-crossing stream (any fixed value; not a tuning knob). */
const BRIDGE_SEED_OFFSET = 0x9e3779b9;

export interface SimulationOutput {
  result: ModelResult;
  /** Terminal log return of each path. */
  terminal: Float64Array;
  /** Log price at each checkpoint: path-major (path × checkpoints.length). */
  checkpoints: Float32Array;
}

/** Standard-normal and gamma samplers on one uniform stream. */
function samplers(u: () => number) {
  let spare: number | null = null;
  const normal = () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    let a = 0;
    while (a === 0) a = u();
    const r = Math.sqrt(-2 * Math.log(a));
    const t = 2 * Math.PI * u();
    spare = r * Math.sin(t);
    return r * Math.cos(t);
  };
  /** Gamma(shape ≥ 1, scale 1): Marsaglia–Tsang. */
  const gamma = (shape: number) => {
    const d = shape - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x: number;
      let v: number;
      do {
        x = normal();
        v = 1 + c * x;
      } while (v <= 0);
      v = v * v * v;
      const w = u();
      if (w < 1 - 0.0331 * x ** 4 || Math.log(w) < 0.5 * x * x + d * (1 - v + Math.log(v)))
        return d * v;
    }
  };
  return { normal, gamma };
}

export function simulatePaths(input: SimulationInput): SimulationOutput {
  const H = input.stepFactors.length;
  const N = input.paths;
  const u = seededRandom(input.seed);
  const ub = seededRandom(input.seed + BRIDGE_SEED_OFFSET);
  const { normal, gamma } = samplers(u);
  const inn = input.innovations;
  const nu = inn.kind === 't' ? inn.nu : null;
  const tScale = nu ? Math.sqrt((nu - 2) / nu) : 1;
  const draw: () => number =
    inn.kind === 'bootstrap'
      ? () => inn.pool[Math.floor(u() * inn.pool.length)]!
      : nu
        ? () => (normal() / Math.sqrt((2 * gamma(nu / 2)) / nu)) * tScale
        : normal;

  const { lo, up, drift, omega, alpha, beta } = input;
  const kappa = input.touchScale ?? 1;
  const hasLo = lo !== null;
  const hasUp = up !== null;
  const firstLower = new Float64Array(H);
  const firstUpper = new Float64Array(H);
  const touchLower = new Float64Array(H);
  const touchUpper = new Float64Array(H);
  let below = 0;
  let above = 0;
  const C = input.checkpoints.length;
  const cpIndex = new Int32Array(H).fill(-1);
  input.checkpoints.forEach((k, i) => {
    if (k >= 0 && k < H) cpIndex[k] = i;
  });
  const terminal = new Float64Array(N);
  const cps = new Float32Array(N * C);

  for (let p = 0; p < N; p++) {
    let x = 0;
    let s2 = input.nextVariance;
    let tl = hasLo && lo >= 0; // A level on the wrong side counts as already touched
    let tu = hasUp && up <= 0;
    let first = tl || tu;
    if (tl) touchLower[0]! += 1;
    if (tu) touchUpper[0]! += 1;
    if (tl && !tu) firstLower[0]! += 1;
    else if (tu && !tl) firstUpper[0]! += 1;
    for (let k = 0; k < H; k++) {
      const f = input.stepFactors[k]!;
      const e = Math.sqrt(s2) * draw();
      const x1 = x + drift + f * e;
      const v = f * f * s2 * kappa;
      // Bridge draws come from their own stream, one per side every step, so the paths and the
      // crossing draws don't depend on κ or on earlier hits (common random numbers: a κ > 1 run
      // touches wherever the κ = 1 run did, plus more).
      const uL = ub();
      const uU = ub();
      const uBoth = ub();
      let hitL = false;
      let hitU = false;
      if (hasLo && !tl) {
        hitL = x1 <= lo || (v > 0 && uL < Math.exp((-2 * (x - lo) * (x1 - lo)) / v));
        if (hitL) {
          tl = true;
          touchLower[k]! += 1;
        }
      }
      if (hasUp && !tu) {
        hitU = x1 >= up || (v > 0 && uU < Math.exp((-2 * (up - x) * (up - x1)) / v));
        if (hitU) {
          tu = true;
          touchUpper[k]! += 1;
        }
      }
      if (!first && (hitL || hitU)) {
        first = true;
        // Both inside one step: the side the close ended beyond, else a coin flip.
        const lower = hitL && hitU ? (x1 <= lo! ? true : x1 >= up! ? false : uBoth < 0.5) : hitL;
        if (lower) firstLower[k]! += 1;
        else firstUpper[k]! += 1;
      }
      s2 = omega + alpha * e * e + beta * s2;
      x = x1;
      const ci = cpIndex[k]!;
      if (ci >= 0) cps[p * C + ci] = x;
    }
    terminal[p] = x;
    if (hasLo && x <= lo) below++;
    if (hasUp && x >= up) above++;
  }

  const cdf = (counts: Float64Array) => {
    const out = new Array<number>(H);
    let acc = 0;
    for (let k = 0; k < H; k++) out[k] = (acc += counts[k]!) / N;
    return out;
  };
  return {
    result: {
      firstLowerCdf: cdf(firstLower),
      firstUpperCdf: cdf(firstUpper),
      touchLowerCdf: cdf(touchLower),
      touchUpperCdf: cdf(touchUpper),
      pBelow: below / N,
      pAbove: above / N,
    },
    terminal,
    checkpoints: cps,
  };
}
