import { describe, expect, it } from 'vitest';
import { INTERVAL_SECONDS } from '@tcc/config/timeframes';
import type { Candle } from '../types';
import {
  aggregateMembers,
  assetScoreSeries,
  buildScoreSnapshot,
  combine,
  forwardReturns,
  fundingFeature,
  ranks,
  rmsNormalize,
  rollingPercentileRank,
  spearman,
  swingStructure,
  validateScores,
  type AssetSeries,
  type DerivativesInput,
} from './index';

const HOUR = INTERVAL_SECONDS['1h'] * 1000;
const START = Date.UTC(2026, 10, 1);

/** Deterministic random walk with optional drift (fraction per bar). */
function walk(n: number, drift = 0, seed = 7, start = 100): Candle[] {
  let s = seed;
  const rand = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648 - 0.5;
  };
  const bars: Candle[] = [];
  let close = start;
  for (let i = 0; i < n; i++) {
    const open = close;
    close = open * (1 + drift + rand() * 0.02);
    const high = Math.max(open, close) * (1 + Math.abs(rand()) * 0.01);
    const low = Math.min(open, close) * (1 - Math.abs(rand()) * 0.01);
    bars.push({ ts: START + i * HOUR, open, high, low, close, volume: 1000 + rand() * 500 });
  }
  return bars;
}

const ctx = { timeframe: 'intraday', interval: '1h', assetClass: 'crypto' } as const;
const last = (x: readonly number[]) => x[x.length - 1]!;

describe('rmsNormalize', () => {
  it('keeps the sign of a persistent value (z-score about zero, not the mean)', () => {
    const out = rmsNormalize(new Array(50).fill(3), 20, 5, 2);
    expect(out[3]).toBeNaN(); // Fewer than minSamples
    expect(last(out)).toBeCloseTo(0.5); // 3 / rms(3) = 1 → 1 / clip
  });
  it('clips large values to ±1', () => {
    const x = [...new Array(30).fill(1), 100];
    expect(last(rmsNormalize(x, 50, 5, 2))).toBe(1);
    expect(
      last(
        rmsNormalize(
          x.map((v) => -v),
          50,
          5,
          2,
        ),
      ),
    ).toBe(-1);
  });
});

describe('combine', () => {
  const weights = {
    trend: 1,
    momentum: 1,
    volume: 0,
    structure: 0,
    derivatives: 1,
    breadth: 0,
    crossAsset: 0,
    news: 1,
  };
  it('gives a missing component’s weight to the others, ignoring pending ones for coverage', () => {
    const r = combine({ trend: 1, momentum: 0 }, weights, [
      'trend',
      'momentum',
      'derivatives',
      'news',
    ]);
    expect(r.signed).toBeCloseTo(0.5);
    expect(r.coverage).toBeCloseTo(2 / 3); // derivatives missing; news is pending
    expect(r.agreement).toBe(1);
  });
  it('measures agreement', () => {
    expect(combine({ trend: 1, momentum: -1 }, weights, ['trend', 'momentum']).agreement).toBe(0);
  });
});

describe('features', () => {
  it('funding is contrarian beyond the neutral band', () => {
    expect(fundingFeature(0.00005)).toBe(-0);
    expect(fundingFeature(0.001)).toBe(-1);
    expect(fundingFeature(-0.001)).toBe(1);
  });
  it('swing structure only counts confirmed swings', () => {
    // Rising zig-zag: higher highs and higher lows.
    const high: number[] = [];
    const low: number[] = [];
    for (let i = 0; i < 60; i++) {
      const base = i * 0.5 + (i % 10 < 5 ? i % 10 : 10 - (i % 10)) * 2;
      high.push(base + 1);
      low.push(base - 1);
    }
    const s = swingStructure(high, low, 2, 2);
    expect(last(s)).toBe(1);
    expect(
      swingStructure(
        high.map((v) => -v),
        low.map((v) => -v),
        2,
        2,
      ).at(-1),
    ).toBe(-1);
  });
  it('rolling percentile rank', () => {
    expect(rollingPercentileRank([1, 2, 3, 4], 10)).toEqual([NaN, 1, 1, 1]);
    expect(rollingPercentileRank([4, 3, 2, 1], 10).at(-1)).toBe(0);
  });
});

describe('assetScoreSeries', () => {
  it('reads an uptrend as bullish and a downtrend as bearish', () => {
    const up = assetScoreSeries(walk(400, 0.004), ctx);
    const down = assetScoreSeries(walk(400, -0.004), ctx);
    expect(last(up.composite)).toBeGreaterThan(0.2);
    expect(last(down.composite)).toBeLessThan(-0.2);
    expect(last(up.ta)).toBeGreaterThan(0.2);
    expect(last(up.confidence)).toBeGreaterThan(0);
    expect(last(up.confidence)).toBeLessThanOrEqual(1);
  });

  it('never looks ahead: scoring a prefix gives the same values as scoring everything', () => {
    const bars = walk(420, 0.0005, 11);
    const deriv: DerivativesInput = {
      funding: bars
        .filter((_, i) => i % 8 === 0)
        .map((b, k) => ({ ts: b.ts, rate: 0.0003 * Math.sin(k) })),
      openInterest: bars.map((b, i) => ({ ts: b.ts, value: 1e6 * (1 + 0.1 * Math.sin(i / 9)) })),
    };
    const full = assetScoreSeries(bars, ctx, deriv);
    for (const cut of [250, 333, 419]) {
      const part = assetScoreSeries(bars.slice(0, cut), ctx, deriv);
      const check = (a: readonly number[], b: readonly number[]) => {
        for (let i = 0; i < cut; i++) {
          if (Number.isNaN(b[i]!)) expect(a[i]).toBeNaN();
          else expect(a[i]).toBeCloseTo(b[i]!, 12);
        }
      };
      check(part.composite, full.composite);
      check(part.confidence, full.confidence);
      for (const [id, s] of Object.entries(full.components))
        check(part.components[id as 'trend']!, s);
      check(part.aboveVwap, full.aboveVwap);
    }
  });

  it('adds a derivatives component only for crypto with inputs', () => {
    const bars = walk(300);
    const deriv: DerivativesInput = { funding: [{ ts: START, rate: 0.001 }], openInterest: [] };
    expect(assetScoreSeries(bars, ctx, deriv).components.derivatives).toBeDefined();
    expect(assetScoreSeries(bars, ctx).components.derivatives).toBeUndefined();
    expect(
      assetScoreSeries(bars, { ...ctx, assetClass: 'equity' }, deriv).components.derivatives,
    ).toBeUndefined();
    const s = assetScoreSeries(bars, ctx, deriv);
    expect(s.derivativesLatest?.funding).toBe(0.001);
  });
});

describe('aggregateMembers', () => {
  const member = (symbol: string, bars: Candle[]) => ({
    symbol,
    series: assetScoreSeries(bars, ctx),
  });

  it('equals the member score when all members are identical', () => {
    const bars = walk(300, 0.002);
    const one = member('A', bars);
    const agg = aggregateMembers([one, member('B', bars)], ['A', 'B'], 'intraday', '1h', 10);
    expect(agg.ts).toHaveLength(10);
    expect(last(agg.components.trend!)).toBeCloseTo(last(one.series.components.trend!), 12);
    expect(agg.breadth.members).toBe(2);
    expect(agg.scored).toEqual(['A', 'B']);
  });

  it('weights members by liquidity and counts breadth', () => {
    const up = member('UP', walk(300, 0.004, 3));
    const down = member('DOWN', walk(300, -0.004, 5));
    (up.series as AssetSeries).dollarVolume = 1e8;
    (down.series as AssetSeries).dollarVolume = 1e2;
    const agg = aggregateMembers([up, down], ['UP', 'DOWN', 'MISSING'], 'intraday', '1h', 5);
    expect(last(agg.composite)).toBeGreaterThan(0); // The liquid member dominates
    expect(agg.breadth.advancers + agg.breadth.decliners).toBe(2);
    expect(last(agg.coverage)).toBeGreaterThan(0);
    expect(agg.members).toEqual(['UP', 'DOWN', 'MISSING']);
  });
});

describe('buildScoreSnapshot', () => {
  it('scores assets, groups, composites and the market, and returns closed-bar history rows', () => {
    const assets = [
      { symbol: 'BTC', name: 'Bitcoin', assetClass: 'crypto' as const, bars: walk(320, 0.003, 1) },
      { symbol: 'ETH', name: 'Ethereum', assetClass: 'crypto' as const, bars: walk(320, 0.002, 2) },
      { symbol: 'SOL', name: 'Solana', assetClass: 'crypto' as const, bars: walk(320, -0.001, 3) },
    ];
    const { snapshot, history } = buildScoreSnapshot({
      timeframe: 'intraday',
      assets,
      groups: [
        { id: 'crypto-majors', name: 'Crypto Majors', members: ['BTC', 'ETH', 'SOL', 'XRP'] },
        { id: 'us-indices', name: 'US Indices', members: ['SPY'] },
      ],
      unavailable: [{ symbol: 'SPY', reason: 'noProvider' }],
      equitiesUnavailable: true,
      sparkPoints: 12,
      now: 0,
    });
    expect(snapshot.assets.map((a) => a.symbol)).toEqual(['BTC', 'ETH', 'SOL']);
    const majors = snapshot.groups[0]!;
    expect(majors.score).not.toBeNull();
    expect(majors.scored).toEqual(['BTC', 'ETH', 'SOL']);
    expect(majors.spark).toHaveLength(12);
    expect(snapshot.groups[1]!.score).toBeNull();
    const crypto = snapshot.market.composites.find((c) => c.id === 'crypto')!;
    expect(crypto.score).not.toBeNull();
    expect(snapshot.market.score).toBeCloseTo(crypto.score!, 0); // Equities missing
    expect(snapshot.market.coverage).toBeLessThan(1);
    expect(snapshot.assets[0]!.price).toBe(assets[0]!.bars.at(-1)!.close);
    expect(history.some((r) => r.subject === 'market')).toBe(true);
    expect(history.find((r) => r.subject === 'asset:BTC')!.price).toBe(
      assets[0]!.bars.at(-2)!.close,
    );
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot); // JSON-safe (no NaN)
  });
});

describe('validation', () => {
  it('ranks with ties and Spearman correlation', () => {
    expect(ranks([10, 20, 20, 30])).toEqual([1, 2.5, 2.5, 4]);
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 1000])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1);
  });
  it('forward returns and hit rate', () => {
    expect(forwardReturns([100, 110, 121], 1)).toEqual(
      [0.1, 0.1, NaN].map((v, i) => (i < 2 ? expect.closeTo(v) : NaN)),
    );
    const stats = validateScores([80, 20, 50, 90], [0.01, -0.02, 0.05, -0.01], 5);
    expect(stats.samples).toBe(4);
    expect(stats.calls).toBe(3);
    expect(stats.hitRate).toBeCloseTo(2 / 3);
    expect(stats.byBand.strongBull!.n).toBe(1);
  });
});
