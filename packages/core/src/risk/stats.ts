// Return statistics: alignment of two price series, correlation, beta, correlation matrices,
// Sharpe / Sortino / max drawdown and the Kelly fraction.

import { RISK } from '@tcc/config/risk';
import { pearson } from '../scoring/validation';
import { mean, variance } from './distributions';

export interface PriceSeries {
  ts: readonly number[];
  close: readonly number[];
}

/**
 * Log returns of two series on the timestamps they share (close-to-close between consecutive
 * shared timestamps), oldest first. Crypto vs an equity therefore compares moves over the same
 * span, overnight gaps included.
 */
export function alignedReturns(
  a: PriceSeries,
  b: PriceSeries,
): { ts: number[]; a: number[]; b: number[] } {
  const bAt = new Map<number, number>();
  b.ts.forEach((t, i) => bAt.set(t, b.close[i]!));
  const ts: number[] = [];
  const ca: number[] = [];
  const cb: number[] = [];
  a.ts.forEach((t, i) => {
    const vb = bAt.get(t);
    if (vb !== undefined && a.close[i]! > 0 && vb > 0) {
      ts.push(t);
      ca.push(a.close[i]!);
      cb.push(vb);
    }
  });
  const out = { ts: [] as number[], a: [] as number[], b: [] as number[] };
  for (let i = 1; i < ts.length; i++) {
    out.ts.push(ts[i]!);
    out.a.push(Math.log(ca[i]! / ca[i - 1]!));
    out.b.push(Math.log(cb[i]! / cb[i - 1]!));
  }
  return out;
}

/** Beta of `asset` returns on `benchmark` returns: cov(a, b) / var(b). */
export function beta(asset: readonly number[], benchmark: readonly number[]): number {
  const n = Math.min(asset.length, benchmark.length);
  if (n < 2) return NaN;
  const ma = mean(asset.slice(0, n));
  const mb = mean(benchmark.slice(0, n));
  let cov = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    cov += (asset[i]! - ma) * (benchmark[i]! - mb);
    vb += (benchmark[i]! - mb) ** 2;
  }
  return vb > 0 ? cov / vb : NaN;
}

export interface PairStats {
  correlation: number;
  beta: number;
  /** Overlapping returns used. */
  n: number;
}

/** Correlation and beta of `asset` against `benchmark` over the last `window` shared returns. */
export function pairStats(
  asset: PriceSeries,
  benchmark: PriceSeries,
  window: number,
  minOverlap: number = RISK.minOverlap,
): PairStats | null {
  const r = alignedReturns(asset, benchmark);
  const a = r.a.slice(-window);
  const b = r.b.slice(-window);
  if (a.length < minOverlap) return null;
  const correlation = pearson(a, b);
  if (!Number.isFinite(correlation)) return null;
  return { correlation, beta: beta(a, b), n: a.length };
}

/**
 * Symmetric correlation matrix over the last `window` shared returns of each pair. Diagonal 1
 * (for a series with enough data), null where a pair has fewer than `minOverlap` shared returns.
 */
export function correlationMatrix(
  series: readonly PriceSeries[],
  window: number,
  minOverlap: number = RISK.minOverlap,
): (number | null)[][] {
  const n = series.length;
  const m: (number | null)[][] = Array.from({ length: n }, () => new Array(n).fill(null));
  for (let i = 0; i < n; i++) {
    if (series[i]!.close.length > minOverlap) m[i]![i] = 1;
    for (let j = i + 1; j < n; j++) {
      const s = pairStats(series[i]!, series[j]!, window, minOverlap);
      const c = s ? s.correlation : null;
      m[i]![j] = c;
      m[j]![i] = c;
    }
  }
  return m;
}

/** Mean of the off-diagonal (upper-triangle) cells that have a value. */
export function meanOffDiagonal(m: readonly (readonly (number | null)[])[]): number | null {
  let s = 0;
  let k = 0;
  for (let i = 0; i < m.length; i++) {
    for (let j = i + 1; j < m.length; j++) {
      const v = m[i]![j];
      if (v !== null && v !== undefined) {
        s += v;
        k++;
      }
    }
  }
  return k ? s / k : null;
}

/**
 * Average pairwise correlation through time, on the timestamps every series shares: for each of
 * the last `points` returns, the mean correlation over the `window` returns ending there.
 */
export function rollingMeanCorrelation(
  series: readonly PriceSeries[],
  window: number,
  points: number,
): { ts: number[]; value: number[] } {
  const empty = { ts: [], value: [] };
  if (series.length < 2) return empty;
  let common = new Set(series[0]!.ts);
  for (const s of series.slice(1)) {
    const next = new Set<number>();
    for (const t of s.ts) if (common.has(t)) next.add(t);
    common = next;
  }
  const ts = [...common].sort((a, b) => a - b);
  if (ts.length < window + 2) return empty;
  const returns = series.map((s) => {
    const at = new Map<number, number>();
    s.ts.forEach((t, i) => at.set(t, s.close[i]!));
    const out: number[] = [];
    for (let i = 1; i < ts.length; i++) out.push(Math.log(at.get(ts[i]!)! / at.get(ts[i - 1]!)!));
    return out;
  });
  const total = ts.length - 1;
  const first = Math.max(window, total - points + 1);
  const out = { ts: [] as number[], value: [] as number[] };
  for (let end = first; end <= total; end++) {
    let s = 0;
    let k = 0;
    for (let i = 0; i < returns.length; i++) {
      const xi = returns[i]!.slice(end - window, end);
      for (let j = i + 1; j < returns.length; j++) {
        const c = pearson(xi, returns[j]!.slice(end - window, end));
        if (Number.isFinite(c)) {
          s += c;
          k++;
        }
      }
    }
    out.ts.push(ts[end]!);
    out.value.push(k ? s / k : NaN);
  }
  return out;
}

/** Annualized Sharpe ratio of per-bar log returns (risk-free rate 0). */
export function sharpe(returns: readonly number[], perYear: number): number {
  const sd = Math.sqrt(variance(returns));
  return sd > 0 ? (mean(returns) / sd) * Math.sqrt(perYear) : NaN;
}

/** Annualized Sortino ratio: mean over downside deviation √(mean(min(r, 0)²)). */
export function sortino(returns: readonly number[], perYear: number): number {
  if (!returns.length) return NaN;
  let d = 0;
  for (const r of returns) if (r < 0) d += r * r;
  const dd = Math.sqrt(d / returns.length);
  return dd > 0 ? (mean(returns) / dd) * Math.sqrt(perYear) : NaN;
}

/** Largest peak-to-trough fall of `close`, as a positive fraction of the peak. */
export function maxDrawdown(close: readonly number[]): number {
  let peak = -Infinity;
  let worst = 0;
  for (const c of close) {
    if (c > peak) peak = c;
    else if (peak > 0) worst = Math.max(worst, (peak - c) / peak);
  }
  return worst;
}

/**
 * Kelly fraction for a long position from per-bar simple returns: f* = μ / σ² (continuous
 * approximation). `suggested` = f* × `fraction`, clamped to 0…`cap` (0 when there is no edge).
 */
export function kellyFraction(
  simpleReturns: readonly number[],
  fraction: number = RISK.kellyFraction,
  cap: number = RISK.kellyCap,
): { full: number; suggested: number } {
  const v = variance(simpleReturns);
  const full = v > 0 ? mean(simpleReturns) / v : NaN;
  const suggested = Number.isFinite(full) ? Math.min(cap, Math.max(0, full * fraction)) : NaN;
  return { full, suggested };
}
