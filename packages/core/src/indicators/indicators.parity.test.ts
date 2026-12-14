// Parity: every indicator against reference values from TA-Lib (source "talib") or an
// independent NumPy implementation (source "reference"). Regenerate the fixture with
// scripts/reference/generate_indicator_fixtures.py.
import { describe, expect, it } from 'vitest';
import type { AnchorPeriod } from '@tcc/config/indicators';
import reference from './__fixtures__/reference.json';
import * as ind from './index';

interface Case {
  name: string;
  params: Record<string, number | string>;
  source: 'talib' | 'reference';
  outputs: Record<string, unknown>;
}
interface Fixture {
  talibVersion: string;
  input: {
    ts: number[];
    open: number[];
    high: number[];
    low: number[];
    close: number[];
    volume: number[];
  };
  cases: Case[];
}

const fixture = reference as unknown as Fixture;
const { ts, open, high, low, close, volume } = fixture.input;

const REL_TOLERANCE = 1e-9;

// TA-Lib trims all outputs of these functions to the bar where the last one starts; TCC shows
// each output from its own first bar. Those earlier values are checked by separate cases
// (signal = 1 / smoothD = 1), so leading gaps in the reference are allowed here.
const TRIMMED_BY_TALIB = new Set(['macd', 'stochRsi']);

const keysFor = (anchor: unknown) => ind.periodKeys(ts, anchor as AnchorPeriod, 'UTC');

type Runner = (p: Record<string, number | string>) => Record<string, unknown>;
const num = (p: Record<string, number | string>, key: string) => p[key] as number;

const RUNNERS: Record<string, Runner> = {
  sma: (p) => ({ value: ind.sma(close, num(p, 'period')) }),
  ema: (p) => ({ value: ind.ema(close, num(p, 'period')) }),
  macd: (p) => ind.macd(close, num(p, 'fast'), num(p, 'slow'), num(p, 'signal')),
  dmi: (p) => ind.dmi(high, low, close, num(p, 'period')),
  supertrend: (p) => ind.supertrend(high, low, close, num(p, 'period'), num(p, 'multiplier')),
  ichimoku: (p) => {
    const r = ind.ichimoku(
      high,
      low,
      num(p, 'conversion'),
      num(p, 'base'),
      num(p, 'spanB'),
      num(p, 'displacement'),
    );
    return { tenkan: r.tenkan, kijun: r.kijun, spanA: r.spanA, spanB: r.spanB };
  },
  linregSlope: (p) => ({ value: ind.linregSlope(close, num(p, 'period')) }),
  rsi: (p) => ({ value: ind.rsi(close, num(p, 'period')) }),
  stochRsi: (p) =>
    ind.stochRsi(
      close,
      num(p, 'rsiPeriod'),
      num(p, 'stochPeriod'),
      num(p, 'smoothK'),
      num(p, 'smoothD'),
    ),
  roc: (p) => ({ value: ind.roc(close, num(p, 'period')) }),
  willr: (p) => ({ value: ind.willr(high, low, close, num(p, 'period')) }),
  trueRange: () => ({ value: ind.trueRange(high, low, close) }),
  atr: (p) => ({ value: ind.atr(high, low, close, num(p, 'period')) }),
  bollinger: (p) => ({ ...ind.bollinger(close, num(p, 'period'), num(p, 'stdDev')) }),
  keltner: (p) => {
    const r = ind.keltner(
      high,
      low,
      close,
      num(p, 'emaPeriod'),
      num(p, 'atrPeriod'),
      num(p, 'multiplier'),
    );
    return { upper: r.upper, lower: r.lower };
  },
  closeToCloseVol: (p) => ({ value: ind.closeToCloseVol(close, num(p, 'period')) }),
  parkinsonVol: (p) => ({ value: ind.parkinsonVol(high, low, num(p, 'period')) }),
  garmanKlassVol: (p) => ({ value: ind.garmanKlassVol(open, high, low, close, num(p, 'period')) }),
  yangZhangVol: (p) => ({ value: ind.yangZhangVol(open, high, low, close, num(p, 'period')) }),
  vwap: (p) => ind.vwap(high, low, close, volume, keysFor(p.anchor)),
  obv: () => ({ value: ind.obv(close, volume) }),
  accumulationDistribution: () => ({
    value: ind.accumulationDistribution(high, low, close, volume),
  }),
  cmf: (p) => ({ value: ind.cmf(high, low, close, volume, num(p, 'period')) }),
  mfi: (p) => ({ value: ind.mfi(high, low, close, volume, num(p, 'period')) }),
  volumeProfile: (p) => {
    const r = ind.volumeProfile(
      high,
      low,
      volume,
      num(p, 'lookback'),
      num(p, 'bins'),
      num(p, 'valueAreaPct'),
    )!;
    return {
      poc: r.poc,
      valueAreaHigh: r.valueAreaHigh,
      valueAreaLow: r.valueAreaLow,
      binVolumes: r.bins.map((b) => b.volume),
    };
  },
  pivots: (p) => ({ ...ind.pivots(high, low, close, keysFor(p.anchor)) }),
  swings: (p) => ind.swings(high, low, num(p, 'left'), num(p, 'right')),
  clusterLevels: (p) => {
    const s = ind.swings(high, low, num(p, 'left'), num(p, 'right'));
    return {
      levels: ind.clusterLevels([...s.highs, ...s.lows], num(p, 'tolerance'), num(p, 'minTouches')),
    };
  },
  openingRange: (p) => ind.openingRange(high, low, keysFor(p.anchor), num(p, 'bars')),
  zscore: (p) => ({ value: ind.zscore(close, num(p, 'period')) }),
  hurstExponent: (p) => ({
    value: ind.hurstExponent(close, num(p, 'window'), num(p, 'minChunk')),
  }),
  autocorrelation: (p) => ({
    value: ind.autocorrelation(close, num(p, 'lag'), num(p, 'window')),
  }),
};

/** Compare actual against expected; returns the first mismatch path, or null. */
function mismatch(
  actual: unknown,
  expected: unknown,
  path: string,
  allowLeading = false,
): string | null {
  if (Array.isArray(expected) && Array.isArray(actual) && allowLeading) {
    const first = expected.findIndex((v) => v !== null);
    if (first > 0) {
      return mismatch(actual.slice(first), expected.slice(first), `${path}[${first}…]`);
    }
  }
  if (expected === null) {
    return typeof actual === 'number' && Number.isNaN(actual)
      ? null
      : `${path}: expected no value, got ${String(actual)}`;
  }
  if (typeof expected === 'number') {
    if (typeof actual !== 'number' || !Number.isFinite(actual)) {
      return `${path}: expected ${expected}, got ${String(actual)}`;
    }
    const tol = REL_TOLERANCE * Math.max(1, Math.abs(expected));
    return Math.abs(actual - expected) <= tol
      ? null
      : `${path}: expected ${expected}, got ${actual}`;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) return `${path}: expected an array`;
    if (actual.length !== expected.length) {
      return `${path}: length ${actual.length} ≠ ${expected.length}`;
    }
    for (let i = 0; i < expected.length; i++) {
      const m = mismatch(actual[i], expected[i], `${path}[${i}]`);
      if (m) return m;
    }
    return null;
  }
  if (typeof expected === 'object') {
    for (const [k, v] of Object.entries(expected as Record<string, unknown>)) {
      const m = mismatch((actual as Record<string, unknown>)?.[k], v, `${path}.${k}`, allowLeading);
      if (m) return m;
    }
    return null;
  }
  return actual === expected
    ? null
    : `${path}: expected ${String(expected)}, got ${String(actual)}`;
}

describe(`indicator parity (TA-Lib ${fixture.talibVersion})`, () => {
  it('has a runner for every reference case', () => {
    const missing = fixture.cases.filter((c) => !RUNNERS[c.name]).map((c) => c.name);
    expect(missing).toEqual([]);
  });

  for (const c of fixture.cases) {
    it(`${c.name} ${JSON.stringify(c.params)} matches ${c.source}`, () => {
      const run = RUNNERS[c.name];
      if (!run) return;
      expect(mismatch(run(c.params), c.outputs, c.name, TRIMMED_BY_TALIB.has(c.name))).toBeNull();
    });
  }
});
