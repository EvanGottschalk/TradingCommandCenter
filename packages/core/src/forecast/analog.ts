// Historical-analog model (Plans/5 §2.4): "in past situations where the levels were this many ATRs
// away, what happened?" At every past bar whose whole window is in the past, the levels are put at
// the same distance in ATR units (ATR as a fraction of price) and the real highs and lows of the
// next H bars are replayed. A bar touching both levels first counts half to each.
import { FORECAST } from '@tcc/config/forecast';
import { atr } from '../indicators/volatility';
import type { Candle } from '../types';
import { scanWindow } from './outcome';
import type { ModelResult } from './types';

export interface AnalogInput {
  bars: readonly Candle[];
  /** Signed log distances of the levels from spot (null = unused). */
  lo: number | null;
  up: number | null;
  steps: number;
}

export interface AnalogOutput {
  result: ModelResult;
  samples: number;
}

export function analogModel({ bars, lo, up, steps: H }: AnalogInput): AnalogOutput | null {
  const n = bars.length;
  const atrSeries = atr(
    bars.map((b) => b.high),
    bars.map((b) => b.low),
    bars.map((b) => b.close),
    FORECAST.analog.atrPeriod,
  );
  const last = n - 1;
  const atrNow = atrSeries[last]! / bars[last]!.close;
  if (!(atrNow > 0)) return null;

  const firstLower = new Float64Array(H);
  const firstUpper = new Float64Array(H);
  const touchLower = new Float64Array(H);
  const touchUpper = new Float64Array(H);
  let below = 0;
  let above = 0;
  let samples = 0;
  // Window i covers bars i+1 … i+H, all of which must exist (i + H ≤ last): no look-ahead past `bars`.
  for (let i = FORECAST.analog.atrPeriod; i + H <= last; i++) {
    const c = bars[i]!.close;
    const a = atrSeries[i]! / c;
    if (!(a > 0) || !(c > 0)) continue;
    const scale = a / atrNow;
    const L = lo === null ? null : c * Math.exp(lo * scale);
    const U = up === null ? null : c * Math.exp(up * scale);
    const scan = scanWindow(bars, i, H, L, U);
    if (scan.touchLowerStep >= 0) touchLower[scan.touchLowerStep]! += 1;
    if (scan.touchUpperStep >= 0) touchUpper[scan.touchUpperStep]! += 1;
    if (scan.first === 'lower') firstLower[scan.firstStep]! += 1;
    else if (scan.first === 'upper') firstUpper[scan.firstStep]! += 1;
    else if (scan.first === 'both') {
      firstLower[scan.firstStep]! += 0.5;
      firstUpper[scan.firstStep]! += 0.5;
    }
    const end = Math.log(bars[i + H]!.close / c) / scale;
    if (lo !== null && end <= lo) below++;
    if (up !== null && end >= up) above++;
    samples++;
  }
  if (samples < FORECAST.analog.minOrigins) return null;
  const cdf = (counts: Float64Array) => {
    const out = new Array<number>(H);
    let acc = 0;
    for (let k = 0; k < H; k++) out[k] = (acc += counts[k]!) / samples;
    return out;
  };
  return {
    result: {
      firstLowerCdf: cdf(firstLower),
      firstUpperCdf: cdf(firstUpper),
      touchLowerCdf: cdf(touchLower),
      touchUpperCdf: cdf(touchUpper),
      pBelow: below / samples,
      pAbove: above / samples,
    },
    samples,
  };
}
