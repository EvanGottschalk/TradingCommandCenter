import { describe, expect, it } from 'vitest';
import {
  barsPerYear,
  readingChanges,
  signalTally,
  technicalSentiment,
  technicalSnapshot,
} from './technical';
import type { Candle } from './types';

const HOUR = 3_600_000;

/** A steady uptrend with small wiggles. */
function trendBars(count: number, drift: number): Candle[] {
  const bars: Candle[] = [];
  let price = 100;
  for (let i = 0; i < count; i++) {
    const open = price;
    price = price * (1 + drift) * (1 + 0.002 * Math.sin(i * 1.7));
    bars.push({
      ts: Date.UTC(2026, 10, 1) + i * HOUR,
      open,
      high: Math.max(open, price) * 1.002,
      low: Math.min(open, price) * 0.998,
      close: price,
      volume: 100 + 20 * Math.cos(i),
    });
  }
  return bars;
}

const ctx = { interval: '1h', assetClass: 'crypto' } as const;

describe('technicalSnapshot', () => {
  it('needs a minimum history', () => {
    expect(technicalSnapshot(trendBars(10, 0.003), ctx)).toBeNull();
  });

  it('reads an uptrend as bullish on the trend readings', () => {
    const snap = technicalSnapshot(trendBars(300, 0.003), ctx)!;
    const byId = Object.fromEntries(snap.readings.map((r) => [r.id, r]));
    expect(byId.emaStack!.signal).toBe('bullish');
    expect(byId.emaStack!.value).toBe(3);
    expect(byId.priceVsEmas!.signal).toBe('bullish');
    expect(byId.supertrend!.signal).toBe('bullish');
    expect(byId.linregSlope!.signal).toBe('bullish');
    expect(byId.ichimoku!.state).toBe('aboveCloud');
    expect(byId.rsi!.value).toBeGreaterThan(55);
    expect(signalTally(snap.readings).trend.bullish).toBeGreaterThanOrEqual(5);
  });

  it('reads a downtrend as bearish', () => {
    const snap = technicalSnapshot(trendBars(300, -0.003), ctx)!;
    const byId = Object.fromEntries(snap.readings.map((r) => [r.id, r]));
    expect(byId.emaStack!.signal).toBe('bearish');
    expect(byId.supertrend!.signal).toBe('bearish');
    expect(byId.vwap!.signal).toBe('bearish');
  });

  it('volatility readings are never directional and come with levels', () => {
    const snap = technicalSnapshot(trendBars(300, 0.001), ctx)!;
    for (const r of snap.readings.filter((x) => x.group === 'volatility')) {
      expect(r.signal).toBe('neutral');
    }
    expect(snap.levels.some((l) => l.id === 'vwap')).toBe(true);
    expect(snap.levels.some((l) => l.id === 'pivot')).toBe(true);
  });

  it('only adds the opening range on short intervals', () => {
    const bars = trendBars(300, 0.001);
    const has = (interval: '1h' | '5m') =>
      technicalSnapshot(bars, { interval, assetClass: 'crypto' })!.readings.some(
        (r) => r.id === 'openingRange',
      );
    expect(has('1h')).toBe(false);
    expect(has('5m')).toBe(true);
  });
});

describe('changes', () => {
  it('lists readings whose signal flipped', () => {
    const bars = [...trendBars(200, 0.003)];
    // A sharp drop at the end flips short-term momentum.
    const lastClose = bars[bars.length - 1]!.close;
    for (let k = 1; k <= 3; k++) {
      const close = lastClose * (1 - 0.03 * k);
      bars.push({
        ts: bars[bars.length - 1]!.ts + HOUR,
        open: close * 1.03,
        high: close * 1.031,
        low: close * 0.999,
        close,
        volume: 500,
      });
    }
    const { changes } = technicalSentiment(bars, ctx);
    expect(changes.some((c) => c.id === 'rsi' || c.id === 'stochRsi' || c.id === 'macd')).toBe(
      true,
    );
    expect(readingChanges(null, null)).toEqual([]);
  });
});

describe('barsPerYear', () => {
  it('annualizes crypto around the clock and equities by session', () => {
    expect(barsPerYear('1h', 'crypto')).toBe(365 * 24);
    expect(barsPerYear('1d', 'crypto')).toBe(365);
    expect(barsPerYear('1d', 'equity')).toBe(252);
    expect(barsPerYear('1h', 'equity')).toBeCloseTo(252 * 6.5);
  });
});
