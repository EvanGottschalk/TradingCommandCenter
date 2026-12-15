// Surge detection on 1m candles (config/reactive.ts → SURGE): the move over the last
// `windowMinutes` as a z-score against recent per-minute volatility, plus a volume spike check.

import { SURGE } from '@tcc/config/reactive';
import type { Candle } from '../types';
import type { SurgeReading } from './types';

function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function stdev(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1));
}

export interface SurgeParams {
  windowMinutes: number;
  lookbackMinutes: number;
  minLookbackMinutes: number;
  zTrigger: number;
  volumeTrigger: number;
  volumeMinZ: number;
}

const DEFAULT_PARAMS: SurgeParams = SURGE;

/** The latest surge reading, or null when there aren't enough candles. */
export function surgeReading(
  candles: readonly Candle[],
  params: SurgeParams = DEFAULT_PARAMS,
): SurgeReading | null {
  const w = params.windowMinutes;
  const n = candles.length;
  if (n < w + params.minLookbackMinutes + 1) return null;
  const last = n - 1;
  const start = last - w; // Close at `start` is the move's base
  const base = candles[start]!.close;
  const close = candles[last]!.close;
  if (!(base > 0) || !(close > 0)) return null;
  const r = Math.log(close / base);
  const from = Math.max(1, start - params.lookbackMinutes);
  const returns: number[] = [];
  for (let i = from; i <= start; i++) {
    const a = candles[i - 1]!.close;
    const b = candles[i]!.close;
    if (a > 0 && b > 0) returns.push(Math.log(b / a));
  }
  if (returns.length < params.minLookbackMinutes) return null;
  const sigma = stdev(returns);
  const z = sigma > 0 ? r / (sigma * Math.sqrt(w)) : 0;
  // Volume: the move window vs the median of earlier non-overlapping windows of the same length.
  let windowVol = 0;
  for (let i = start + 1; i <= last; i++) windowVol += candles[i]!.volume;
  const blocks: number[] = [];
  for (let end = start; end - w >= from - 1; end -= w) {
    let v = 0;
    for (let i = end - w + 1; i <= end; i++) v += candles[i]!.volume;
    blocks.push(v);
  }
  const typical = median(blocks);
  const volumeRatio = typical > 0 ? windowVol / typical : 0;
  const triggered =
    Math.abs(z) >= params.zTrigger ||
    (volumeRatio >= params.volumeTrigger && Math.abs(z) >= params.volumeMinZ);
  return {
    z,
    returnPct: (Math.exp(r) - 1) * 100,
    volumeRatio,
    sigma,
    triggered,
    direction: r >= 0 ? 1 : -1,
    at: candles[last]!.ts,
  };
}

/**
 * Real candles followed by a synthetic `windowMinutes` move of `move` (fraction, e.g. −0.03) with
 * heavy volume, for testing the surge flow end to end.
 */
export function withSimulatedMove(
  candles: readonly Candle[],
  move: number,
  volumeMultiple: number,
  windowMinutes: number = SURGE.windowMinutes,
): Candle[] {
  const out = candles.slice();
  const last = candles[candles.length - 1];
  if (!last) return out;
  const step = (1 + move) ** (1 / windowMinutes);
  const typicalVol = median(candles.slice(-SURGE.lookbackMinutes).map((c) => c.volume)) || 1;
  let price = last.close;
  for (let k = 1; k <= windowMinutes; k++) {
    const open = price;
    price = open * step;
    out.push({
      ts: last.ts + k * 60_000,
      open,
      high: Math.max(open, price),
      low: Math.min(open, price),
      close: price,
      volume: typicalVol * volumeMultiple,
    });
  }
  return out;
}
