// Plans/7: range adjustment (κ) and the accuracy-experiment tools.
import { describe, expect, it } from 'vitest';
import { seededNormal } from '../risk/distributions';
import type { Candle } from '../types';
import { calibrationRecords, type CalibrationRecord } from './calibration';
import { closedFormModel } from './closed-form';
import {
  pairedComparison,
  reblend,
  splitByTime,
  verdict,
  weightsWithAnalogShare,
} from './experiment';
import { rangeRatio } from './fit';
import { forecast } from './forecast';
import { simulatePaths } from './simulate';

const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 0, 5);

/**
 * Hourly bars from a fine random walk (`sub` steps per bar): highs and lows are the real path
 * extremes, plus an optional extra wick of `wick` × σ on both sides.
 */
function pathBars(n: number, sigma: number, seed: number, sub = 60, wick = 0): Candle[] {
  const z = seededNormal(seed);
  const s = sigma / Math.sqrt(sub);
  const bars: Candle[] = [];
  let x = Math.log(100);
  for (let i = 0; i < n; i++) {
    const open = Math.exp(x);
    let hi = x;
    let lo = x;
    for (let j = 0; j < sub; j++) {
      x += s * z();
      hi = Math.max(hi, x);
      lo = Math.min(lo, x);
    }
    bars.push({
      ts: T0 + i * HOUR,
      open,
      high: Math.exp(hi + wick * sigma),
      low: Math.exp(lo - wick * sigma),
      close: Math.exp(x),
      volume: 1,
    });
  }
  return bars;
}

describe('range ratio', () => {
  it('is about 1 for a Brownian path and above 1 for wicky bars', () => {
    expect(rangeRatio(pathBars(1500, 0.01, 3))).toBeLessThan(1.05);
    expect(rangeRatio(pathBars(1500, 0.01, 3, 60, 0.5))).toBeGreaterThan(1.5);
  });
  it('stays within its clamp', () => {
    expect(rangeRatio(pathBars(1500, 0.01, 3, 60, 5))).toBe(2.5);
    expect(rangeRatio([])).toBe(1);
  });
});

describe('range adjustment', () => {
  const base = { lo: -0.03, up: 0.04, stepVariance: new Array(48).fill(1e-4), drift: 0 };
  it('closed form: κ = 1 changes nothing; κ > 1 raises touches, not terminal odds', () => {
    const plain = closedFormModel(base);
    expect(closedFormModel({ ...base, touchScale: 1 })).toEqual(plain);
    const wide = closedFormModel({ ...base, touchScale: 2 });
    expect(wide.touchLowerCdf.at(-1)!).toBeGreaterThan(plain.touchLowerCdf.at(-1)!);
    expect(wide.touchUpperCdf.at(-1)!).toBeGreaterThan(plain.touchUpperCdf.at(-1)!);
    expect(wide.pAbove).toBe(plain.pAbove);
    expect(wide.pBelow).toBe(plain.pBelow);
  });

  it('simulation: same paths for any κ, with touches only added', () => {
    const input = {
      paths: 4000,
      seed: 5,
      drift: 0,
      omega: 1e-4,
      alpha: 0,
      beta: 0,
      nextVariance: 1e-4,
      stepFactors: new Array(24).fill(1),
      innovations: { kind: 't' as const, nu: null },
      lo: -0.03,
      up: 0.03,
      checkpoints: [],
    };
    const plain = simulatePaths(input);
    const wide = simulatePaths({ ...input, touchScale: 2 });
    expect(Array.from(wide.terminal)).toEqual(Array.from(plain.terminal));
    expect(wide.result.pAbove).toBe(plain.result.pAbove);
    for (let k = 0; k < 24; k++) {
      expect(wide.result.touchLowerCdf[k]!).toBeGreaterThanOrEqual(plain.result.touchLowerCdf[k]!);
      expect(wide.result.touchUpperCdf[k]!).toBeGreaterThanOrEqual(plain.result.touchUpperCdf[k]!);
    }
    expect(wide.result.touchUpperCdf.at(-1)!).toBeGreaterThan(plain.result.touchUpperCdf.at(-1)!);
  });

  it('forecast: reports κ and raises Q4 when on; terminal odds unchanged', () => {
    const bars = pathBars(1500, 0.01, 8, 30, 0.4);
    const spot = bars.at(-1)!.close;
    const run = (rangeAdjust: boolean) =>
      forecast({
        bars,
        interval: '1h',
        request: { question: 'q4', lower: spot / 1.04, upper: spot * 1.04, horizonMs: 24 * HOUR },
        nowMs: bars.at(-1)!.ts + HOUR,
        paths: 2000,
        seed: 3,
        lean: true,
        rangeAdjust,
      });
    const off = run(false);
    const on = run(true);
    if (!off.ok || !on.ok) throw new Error('forecast failed');
    expect(off.result.inputs.rangeRatio).toBeNull();
    expect(on.result.inputs.rangeRatio!).toBeGreaterThan(1.2);
    expect(on.result.blend.pEither).toBeGreaterThan(off.result.blend.pEither);
    expect(on.result.blend.pAbove).toBeCloseTo(off.result.blend.pAbove, 12);
  });
});

describe('experiment tools', () => {
  const recs = calibrationRecords({
    bars: pathBars(1500, 0.01, 4, 20, 0.3),
    interval: '1h',
    horizons: [12, 24],
    origins: 12,
    fitBars: 1000,
    paths: 300,
    seed: 9,
    symbol: 'TEST',
    variants: ['base', 'range'],
  });
  const base = recs.filter((r) => r.variant === 'base');

  it('steps origins back by their own horizon and runs every variant on the same questions', () => {
    const origins = [...new Set(base.map((r) => r.originTs!))].sort((a, b) => b - a);
    expect(origins.length).toBeGreaterThan(12 - 1);
    const gaps = origins.slice(1).map((t, i) => (origins[i]! - t) / HOUR);
    expect(gaps.every((g) => g === 12 || g === 24)).toBe(true);
    const range = recs.filter((r) => r.variant === 'range' && r.model === 'blend');
    expect(range.length).toBe(base.filter((r) => r.model === 'blend').length);
  });

  it('re-blends to the live blend with today’s weights', () => {
    const again = reblend(base, weightsWithAnalogShare(0.15), ['q1', 'q3', 'q4']);
    const live = new Map(
      base
        .filter((r) => r.model === 'blend')
        .map((r) => [`${r.originTs}|${r.question}`, r.p] as const),
    );
    expect(again.length).toBe(live.size);
    for (const r of again) expect(r.p).toBeCloseTo(live.get(`${r.originTs}|${r.question}`)!, 9);
  });

  it('splits by time with every symbol of a moment on one side', () => {
    const twin = base.map((r) => ({ ...r, symbol: 'TWIN' }));
    const { fit, holdout } = splitByTime([...base, ...twin], 0.4);
    const latestFit = Math.max(...fit.map((r) => r.originTs!));
    expect(Math.min(...holdout.map((r) => r.originTs!))).toBeGreaterThan(latestFit);
    for (const r of holdout) {
      expect(holdout.some((h) => h.symbol !== r.symbol && h.originTs === r.originTs)).toBe(true);
    }
  });

  it('compares paired Brier scores with a cluster bootstrap', () => {
    const blend = base.filter((r) => r.model === 'blend');
    const same = pairedComparison(blend, blend, { iterations: 200, seed: 1, interval: 0.9 });
    expect(same).toMatchObject({ n: blend.length, meanDiff: 0, lo: 0, hi: 0 });
    const perfect: CalibrationRecord[] = blend.map((r) => ({ ...r, p: r.y }));
    const better = pairedComparison(blend, perfect, { iterations: 200, seed: 1, interval: 0.9 });
    expect(better.variantBrier).toBe(0);
    expect(better.hi!).toBeLessThan(0);
    expect(better.clusters).toBe(new Set(blend.map((r) => r.originTs)).size);
  });

  it('applies the decision rule', () => {
    const c = (meanDiff: number, lo: number, hi: number) => ({
      n: 100,
      clusters: 50,
      baseBrier: 0.2,
      variantBrier: 0.2 + meanDiff,
      meanDiff,
      lo,
      hi,
    });
    const good = {
      q1: c(0, -0.01, 0.01),
      q2: c(0, 0, 0),
      q3: c(-0.01, -0.02, 0),
      q4: c(-0.01, -0.02, 0),
    };
    expect(verdict(good, c(-0.01, -0.015, -0.005))).toEqual({ ships: true, reasons: [] });
    expect(verdict(good, c(-0.01, -0.02, 0.001)).ships).toBe(false);
    const hurtsQ2 = { ...good, q2: c(0.01, 0.005, 0.015) };
    expect(verdict(hurtsQ2, c(-0.01, -0.015, -0.005)).reasons).toEqual(['Q2 worse beyond noise']);
  });
});
