import { describe, expect, it } from 'vitest';
import { FORECAST } from '@tcc/config/forecast';
import { normalCdf, seededNormal } from '../risk/distributions';
import type { Candle } from '../types';
import { analogModel } from './analog';
import { confidenceOf, summarize, timeQuantiles } from './blend';
import {
  baseRateBrier,
  brier,
  calibrationRecords,
  headlineOutcome,
  reliability,
} from './calibration';
import { closedFormModel, firstExitUpper, touchProbability } from './closed-form';
import { estimateNu, seasonalFactors } from './fit';
import { forecast, levelsValid } from './forecast';
import { resolveOutcome } from './outcome';
import { simulatePaths } from './simulate';
import { futureStepOffsets, sessionPattern } from './time';

const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 0, 5); // A Monday

/** Geometric random walk with constant per-bar volatility, hourly bars. */
function gbmBars(n: number, sigma: number, seed: number, intervalMs = HOUR): Candle[] {
  const z = seededNormal(seed);
  const bars: Candle[] = [];
  let price = 100;
  for (let i = 0; i < n; i++) {
    const open = price;
    price = open * Math.exp(sigma * z());
    const hi = Math.max(open, price) * (1 + sigma * 0.3);
    const lo = Math.min(open, price) * (1 - sigma * 0.3);
    bars.push({ ts: T0 + i * intervalMs, open, high: hi, low: lo, close: price, volume: 1 });
  }
  return bars;
}

describe('closed form', () => {
  it('single-barrier touch matches the reflection principle without drift', () => {
    expect(touchProbability(0.1, 0, 0.01)).toBeCloseTo(2 * normalCdf(-1), 10);
    expect(touchProbability(-0.1, 0, 0.01)).toBe(1);
  });
  it('first exit tends to ln(S/L)/ln(U/L) without drift', () => {
    const a = Math.log(100 / 95);
    const b = Math.log(110 / 100);
    const v = 1000 * (a + b) ** 2;
    expect(firstExitUpper(a, b, 0, v)).toBeCloseTo(a / (a + b), 4);
    expect(firstExitUpper(b, a, 0, v)).toBeCloseTo(b / (a + b), 4);
  });
  it('first exit with drift tends to the scale-function formula', () => {
    const [a, b, m] = [0.5, 1, 0.3];
    const expected = (1 - Math.exp(2 * m * a)) / (Math.exp(-2 * m * b) - Math.exp(2 * m * a));
    expect(firstExitUpper(a, b, m, 400)).toBeCloseTo(expected, 4);
  });
  it('gives consistent CDFs and terminal probabilities', () => {
    const r = closedFormModel({
      lo: -0.02,
      up: 0.03,
      stepVariance: new Array(48).fill(1e-4),
      drift: 0,
    });
    const s = summarize(r);
    expect(s.pLowerFirst + s.pUpperFirst + s.pNeither).toBeCloseTo(1, 10);
    expect(s.pTouchLower).toBeGreaterThanOrEqual(s.pLowerFirst);
    expect(s.pBelow).toBeCloseTo(normalCdf(-0.02 / Math.sqrt(48e-4)), 10);
    for (let k = 1; k < 48; k++)
      expect(r.firstUpperCdf[k]!).toBeGreaterThanOrEqual(r.firstUpperCdf[k - 1]!);
  });
});

describe('simulation', () => {
  const base = {
    drift: 0,
    omega: 1e-4,
    alpha: 0,
    beta: 0,
    nextVariance: 1e-4,
    stepFactors: new Array(48).fill(1),
    lo: -0.02,
    up: 0.03,
    checkpoints: [],
  };
  it('matches the closed form with Gaussian constant volatility (bridge-corrected touches)', () => {
    const sim = simulatePaths({
      ...base,
      paths: 20_000,
      seed: 7,
      innovations: { kind: 't', nu: null },
    });
    const closed = closedFormModel({
      lo: -0.02,
      up: 0.03,
      stepVariance: new Array(48).fill(1e-4),
      drift: 0,
    });
    const a = summarize(sim.result);
    const b = summarize(closed);
    expect(a.pTouchLower).toBeCloseTo(b.pTouchLower, 1);
    expect(Math.abs(a.pTouchLower - b.pTouchLower)).toBeLessThan(0.015);
    expect(Math.abs(a.pUpperFirst - b.pUpperFirst)).toBeLessThan(0.015);
    expect(Math.abs(a.pBelow - b.pBelow)).toBeLessThan(0.015);
  });
  it('is reproducible for a seed', () => {
    const run = () =>
      simulatePaths({ ...base, paths: 500, seed: 3, innovations: { kind: 't', nu: 5 } }).result
        .pAbove;
    expect(run()).toBe(run());
  });
});

describe('fitting', () => {
  it('estimates Student-t degrees of freedom from kurtosis', () => {
    const z = seededNormal(11);
    const nu = 10;
    const draws: number[] = [];
    for (let i = 0; i < 200_000; i++) {
      let chi = 0;
      for (let j = 0; j < nu; j++) chi += z() ** 2;
      draws.push(z() / Math.sqrt(chi / nu));
    }
    const est = estimateNu(draws)!;
    expect(est).toBeGreaterThan(7);
    expect(est).toBeLessThan(15);
  });
  it('recovers a planted time-of-day volatility pattern', () => {
    const z = seededNormal(5);
    const times: number[] = [];
    const returns: number[] = [];
    for (let i = 0; i < 24 * 400; i++) {
      const t = T0 + i * HOUR + HOUR / 2;
      times.push(t);
      returns.push(z() * (new Date(t).getUTCHours() === 14 ? 0.02 : 0.01));
    }
    const s = seasonalFactors(times, returns, HOUR);
    expect(s.factors[14]! / s.factors[3]!).toBeGreaterThan(1.8);
    expect(s.factors[14]! / s.factors[3]!).toBeLessThan(2.2);
  });
});

describe('time grid', () => {
  it('steps every interval for continuous markets', () => {
    expect(futureStepOffsets(0, HOUR, 3 * HOUR, null)).toEqual([HOUR, 2 * HOUR, 3 * HOUR]);
  });
  it('repeats the session pattern on weekdays only', () => {
    // Equity-like bars: 14:00 and 15:00 UTC on weekdays for two weeks
    const ts: number[] = [];
    for (let d = 0; d < 14; d++) {
      const day = T0 + d * 24 * HOUR;
      const wd = new Date(day).getUTCDay();
      if (wd === 0 || wd === 6) continue;
      ts.push(day + 14 * HOUR, day + 15 * HOUR);
    }
    const pattern = sessionPattern(ts, HOUR)!;
    expect(pattern).toEqual([14 * HOUR, 15 * HOUR]);
    const friday = T0 + 4 * 24 * HOUR + 20 * HOUR; // Friday 20:00
    const offsets = futureStepOffsets(friday, HOUR, 4 * 24 * HOUR, pattern);
    expect(offsets[0]).toBe(3 * 24 * HOUR - 20 * HOUR + 15 * HOUR); // Monday 15:00 close
  });
});

describe('analogs', () => {
  it('replays real windows without looking past the last bar', () => {
    const bars: Candle[] = [];
    for (let i = 0; i < 200; i++) {
      const c = 100 * 1.01 ** i;
      bars.push({
        ts: T0 + i * HOUR,
        open: c / 1.01,
        high: c * 1.001,
        low: (c / 1.01) * 0.999,
        close: c,
        volume: 1,
      });
    }
    const out = analogModel({ bars, lo: Math.log(0.97), up: Math.log(1.025), steps: 5 })!;
    expect(out.samples).toBe(199 - 5 - FORECAST.analog.atrPeriod + 1);
    const s = summarize(out.result);
    expect(s.pUpperFirst).toBe(1);
    expect(s.pAbove).toBe(1);
    expect(out.result.firstUpperCdf[1]).toBe(0);
    expect(out.result.firstUpperCdf[2]).toBe(1);
  });
});

describe('outcomes', () => {
  const bar = (i: number, low: number, high: number, close: number): Candle => ({
    ts: T0 + i * HOUR,
    open: close,
    high,
    low,
    close,
    volume: 1,
  });
  const bars = [
    bar(0, 99, 101, 100),
    bar(1, 98, 101, 99),
    bar(2, 94, 111, 100),
    bar(3, 99, 112, 110),
  ];
  it('finds the first touch and its time', () => {
    const o = resolveOutcome(bars, HOUR, T0 + HOUR, 3 * HOUR, 95, 108, T0 + 10 * HOUR);
    expect(o.first).toBe('both');
    expect(o.firstMs).toBe(2 * HOUR);
    expect(o.final).toBe(true);
    expect(o.terminal).toBe(110);
    expect(headlineOutcome('q1', { lower: 95, upper: 108 }, o)).toBe(0.5);
    expect(headlineOutcome('q2', { lower: 95, upper: 108 }, o)).toBe(1);
  });
  it('stays open before the horizon', () => {
    const o = resolveOutcome(bars.slice(0, 2), HOUR, T0, 5 * HOUR, 90, 120, T0 + 2 * HOUR);
    expect(o.first).toBeNull();
    expect(o.final).toBe(false);
    expect(headlineOutcome('q1', { lower: 90, upper: 120 }, o)).toBeNull();
    expect(headlineOutcome('q3', { lower: 90, upper: null }, o)).toBeNull();
  });
});

describe('blend and calibration', () => {
  it('interpolates time quantiles', () => {
    const cdf = [0.25, 0.5, 0.75, 1];
    const t = timeQuantiles(cdf, [1, 2, 3, 4], [0.5]);
    expect(t.probability).toBe(1);
    expect(t.quantiles[0]!.ms).toBeCloseTo(2, 10);
  });
  it('rates agreement as confidence', () => {
    expect(
      confidenceOf([
        { headline: 0.4, weight: 1 },
        { headline: 0.4, weight: 1 },
      ]).label,
    ).toBe('high');
    expect(
      confidenceOf([
        { headline: 0.2, weight: 1 },
        { headline: 0.6, weight: 1 },
      ]).label,
    ).toBe('low');
  });
  it('computes Brier, base rate and reliability', () => {
    const pairs = [
      { p: 0.8, y: 1 },
      { p: 0.6, y: 0 },
      { p: 0.1, y: 0 },
      { p: 0.15, y: 1 },
    ];
    expect(brier(pairs)).toBeCloseTo((0.04 + 0.36 + 0.01 + 0.7225) / 4, 10);
    expect(baseRateBrier(pairs)).toBeCloseTo(0.25, 10);
    const bins = reliability(pairs, 10);
    expect(bins[1]!.n).toBe(2);
    expect(bins[1]!.observed).toBe(0.5);
    expect(bins[8]!.meanP).toBeCloseTo(0.8, 10);
  });
});

describe('forecast', () => {
  const bars = gbmBars(1500, 0.01, 21);
  const spot = bars[bars.length - 1]!.close;
  const nowMs = bars[bars.length - 1]!.ts + HOUR;
  it('answers a symmetric Q1 near 50/50, quickly', () => {
    const res = forecast({
      bars,
      interval: '1h',
      request: { question: 'q1', lower: spot / 1.05, upper: spot * 1.05, horizonMs: 48 * HOUR },
      nowMs,
      seed: 1,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const r = res.result;
    expect(r.blend.pLowerFirst + r.blend.pUpperFirst + r.blend.pNeither).toBeCloseTo(1, 6);
    expect(Math.abs(r.blend.pUpperFirst - r.blend.pLowerFirst)).toBeLessThan(0.1);
    expect(r.models.reduce((s, m) => s + m.weight, 0)).toBeCloseTo(1, 10);
    expect(r.fan.bands.length).toBe(FORECAST.fanQuantiles.length);
    expect(r.terminal.probs.reduce((s, p) => s + p, 0)).toBeCloseTo(1, 6);
    expect(r.stops.low).toBeLessThan(spot);
    expect(r.computedMs).toBeLessThan(3000);
  });
  it('validates levels for the question', () => {
    expect(levelsValid({ question: 'q1', lower: 105, upper: 110, horizonMs: HOUR }, 100)).toBe(
      false,
    );
    expect(levelsValid({ question: 'q2', lower: 105, upper: 110, horizonMs: HOUR }, 100)).toBe(
      true,
    );
    expect(levelsValid({ question: 'q3', lower: null, upper: 95, horizonMs: HOUR }, 100)).toBe(
      false,
    );
    expect(levelsValid({ question: 'q3', lower: 95, upper: null, horizonMs: HOUR }, 100)).toBe(
      true,
    );
    const res = forecast({
      bars,
      interval: '1h',
      request: { question: 'q1', lower: spot * 1.1, upper: spot * 1.2, horizonMs: 48 * HOUR },
      nowMs,
      seed: 1,
    });
    expect(res).toEqual({ ok: false, reason: 'levels' });
  });
  it('scores backtest questions with outcomes from later bars', () => {
    const recs = calibrationRecords({
      bars: gbmBars(1400, 0.01, 4),
      interval: '1h',
      horizons: [12, 24],
      origins: 4,
      fitBars: 1000,
      paths: 200,
      seed: 9,
    });
    expect(recs.length).toBeGreaterThan(0);
    expect(new Set(recs.map((r) => r.question)).size).toBe(4);
    for (const r of recs) {
      expect(r.p).toBeGreaterThanOrEqual(0);
      expect(r.p).toBeLessThanOrEqual(1);
      expect([0, 0.5, 1]).toContain(r.y);
    }
  });
});
