// Does a score predict forward returns? Hit rate, information coefficient (Spearman rank
// correlation) and mean forward return per score band (plan §5.2 "Validation").

import { SCORE_LABEL_BANDS, SCORE_SCALE } from '@tcc/config/scoring';
import { nans, type Series } from '../indicators/util';
import { scoreBand } from '../score';

const finite = Number.isFinite;

/** close[i + horizon] / close[i] − 1 (NaN where the future bar doesn't exist yet). */
export function forwardReturns(close: readonly number[], horizon: number): Series {
  const out = nans(close.length);
  for (let i = 0; i + horizon < close.length; i++) out[i] = close[i + horizon]! / close[i]! - 1;
  return out;
}

/** Ranks with ties averaged (1-based). */
export function ranks(x: readonly number[]): number[] {
  const order = x.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array<number>(x.length);
  for (let k = 0; k < order.length;) {
    let j = k;
    while (j + 1 < order.length && order[j + 1]!.v === order[k]!.v) j++;
    const rank = (k + j) / 2 + 1;
    for (let m = k; m <= j; m++) out[order[m]!.i] = rank;
    k = j + 1;
  }
  return out;
}

export function pearson(x: readonly number[], y: readonly number[]): number {
  const n = x.length;
  if (n < 3 || y.length !== n) return NaN;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i]!;
    my += y[i]!;
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i]! - mx;
    const dy = y[i]! - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
}

/** Spearman rank correlation. */
export function spearman(x: readonly number[], y: readonly number[]): number {
  return pearson(ranks(x), ranks(y));
}

export interface ValidationStats {
  samples: number; // Pairs with both a score and a forward return
  calls: number; // Pairs outside the neutral band
  hitRate: number; // Share of calls whose direction matched the forward return (NaN if none)
  ic: number; // Spearman(score, forward return)
  /** Mean forward return (fraction) per label band. */
  byBand: Record<string, { n: number; meanReturn: number }>;
}

/** Score (0–100) vs forward return pairs; non-finite pairs are skipped. */
export function validateScores(
  scores: readonly number[],
  returns: readonly number[],
  neutralBand: number,
): ValidationStats {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < scores.length; i++) {
    if (finite(scores[i]!) && finite(returns[i]!)) {
      xs.push(scores[i]!);
      ys.push(returns[i]!);
    }
  }
  let calls = 0;
  let hits = 0;
  const byBand: ValidationStats['byBand'] = Object.fromEntries(
    SCORE_LABEL_BANDS.map((b) => [b.id, { n: 0, meanReturn: 0 }]),
  );
  xs.forEach((s, i) => {
    const r = ys[i]!;
    const band = byBand[scoreBand(s).id]!;
    band.n++;
    band.meanReturn += r;
    const offset = s - SCORE_SCALE.neutral;
    if (Math.abs(offset) <= neutralBand || r === 0) return;
    calls++;
    if (Math.sign(offset) === Math.sign(r)) hits++;
  });
  for (const b of Object.values(byBand)) b.meanReturn = b.n ? b.meanReturn / b.n : NaN;
  return {
    samples: xs.length,
    calls,
    hitRate: calls ? hits / calls : NaN,
    ic: spearman(xs, ys),
    byBand,
  };
}
