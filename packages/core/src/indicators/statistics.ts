// Statistical readings: rolling z-score, Hurst exponent, return autocorrelation.

import { sma } from './moving-averages';
import { rollingStdDev, type Series } from './util';

/** Rolling z-score: (value − SMA) ÷ population standard deviation over `period` bars. */
export function zscore(x: readonly number[], period: number): Series {
  const mean = sma(x, period);
  const sd = rollingStdDev(x, period);
  return x.map((v, i) => {
    if (!Number.isFinite(mean[i])) return NaN;
    return sd[i] ? (v - mean[i]!) / sd[i]! : 0;
  });
}

/** Log returns of the last `count` bars (needs count + 1 closes), oldest first. */
export function logReturns(close: readonly number[], count: number): number[] {
  const out: number[] = [];
  for (let i = Math.max(1, close.length - count); i < close.length; i++) {
    out.push(Math.log(close[i]! / close[i - 1]!));
  }
  return out;
}

// Lanczos approximation of ln Γ(x) (g = 7, 9 coefficients; ~15 significant digits).
const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
  1.5056327351493116e-7,
];
export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x);
  const z = x - 1;
  let a = LANCZOS[0]!;
  const t = z + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i]! / (z + i);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Expected R/S of `n` independent returns (Anis–Lloyd with Peters' small-sample factor). */
export function expectedRescaledRange(n: number): number {
  let sum = 0;
  for (let i = 1; i < n; i++) sum += Math.sqrt((n - i) / i);
  const gammaRatio = Math.exp(logGamma((n - 1) / 2) - logGamma(n / 2));
  return ((n - 0.5) / n) * (gammaRatio / Math.sqrt(Math.PI)) * sum;
}

/**
 * Hurst exponent of the last `window` log returns by rescaled-range (R/S) analysis, corrected
 * for small-sample bias (Anis–Lloyd–Peters): 0.5 + the slope of log(mean R/S ÷ expected R/S)
 * against log(chunk size), for chunk sizes minChunk, 2·minChunk, 4·minChunk… up to half the
 * window. Without the correction, short chunks make random walks look trending (≈0.6).
 * ≈0.5 random walk, above trending, below mean-reverting. NaN if the history is too short.
 */
export function hurstExponent(close: readonly number[], window: number, minChunk: number): number {
  if (close.length < window + 1) return NaN;
  const r = logReturns(close, window);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let size = minChunk; size <= window / 2; size *= 2) {
    let total = 0;
    let count = 0;
    for (let start = 0; start + size <= r.length; start += size) {
      let mean = 0;
      for (let i = start; i < start + size; i++) mean += r[i]!;
      mean /= size;
      let cum = 0;
      let max = -Infinity;
      let min = Infinity;
      let variance = 0;
      for (let i = start; i < start + size; i++) {
        const d = r[i]! - mean;
        cum += d;
        max = Math.max(max, cum);
        min = Math.min(min, cum);
        variance += d * d;
      }
      const sd = Math.sqrt(variance / size);
      if (sd > 0) {
        total += (max - min) / sd;
        count++;
      }
    }
    if (count) {
      xs.push(Math.log(size));
      ys.push(Math.log(total / count) - Math.log(expectedRescaledRange(size)));
    }
  }
  if (xs.length < 2) return NaN;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  return 0.5 + num / den;
}

/** Lag-k autocorrelation of the last `window` log returns. NaN if the history is too short. */
export function autocorrelation(close: readonly number[], lag: number, window: number): number {
  if (close.length < window + 1) return NaN;
  const r = logReturns(close, window);
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  let num = 0;
  let den = 0;
  for (let t = 0; t < r.length; t++) {
    den += (r[t]! - mean) ** 2;
    if (t >= lag) num += (r[t]! - mean) * (r[t - lag]! - mean);
  }
  return den ? num / den : 0;
}
