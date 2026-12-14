// Hand-checked cases and edge cases (the parity test covers values on realistic data).
import { describe, expect, it } from 'vitest';
import {
  clusterLevels,
  ema,
  hurstExponent,
  logGamma,
  macd,
  percentileRank,
  periodKey,
  rsi,
  sma,
  stochRsi,
  volumeProfile,
  vwap,
  willr,
} from './index';

const day = (iso: string) => Date.parse(iso);

describe('periodKey', () => {
  it('groups UTC days, Monday-start weeks and months', () => {
    expect(periodKey(day('2026-12-14T00:00:00Z'), 'day', 'UTC')).toBe(
      periodKey(day('2026-12-14T23:59:59Z'), 'day', 'UTC'),
    );
    expect(periodKey(day('2026-12-14T00:00:00Z'), 'day', 'UTC')).not.toBe(
      periodKey(day('2026-12-13T23:59:59Z'), 'day', 'UTC'),
    );
    // 2026-12-14 is a Monday: Sunday 13th belongs to the previous week.
    const monday = periodKey(day('2026-12-14T01:00:00Z'), 'week', 'UTC');
    expect(periodKey(day('2026-12-20T23:00:00Z'), 'week', 'UTC')).toBe(monday);
    expect(periodKey(day('2026-12-13T23:00:00Z'), 'week', 'UTC')).toBe(monday - 1);
    expect(periodKey(day('2026-12-31T23:00:00Z'), 'month', 'UTC')).toBe(
      periodKey(day('2026-12-01T00:00:00Z'), 'month', 'UTC'),
    );
  });

  it('uses the local date in other time zones', () => {
    // 03:00 UTC on Dec 15 is still Dec 14 in New York (UTC−5).
    expect(periodKey(day('2026-12-15T03:00:00Z'), 'day', 'America/New_York')).toBe(
      periodKey(day('2026-12-14T15:00:00Z'), 'day', 'America/New_York'),
    );
    expect(periodKey(day('2026-12-15T06:00:00Z'), 'day', 'America/New_York')).not.toBe(
      periodKey(day('2026-12-14T15:00:00Z'), 'day', 'America/New_York'),
    );
  });
});

describe('moving averages', () => {
  it('SMA and EMA on a tiny series', () => {
    expect(sma([1, 2, 3, 4], 2)).toEqual([NaN, 1.5, 2.5, 3.5]);
    // Seed = mean(1,2,3) = 2; k = 0.5 → 2 + (4 − 2) × 0.5 = 3.
    expect(ema([1, 2, 3, 4], 3)).toEqual([NaN, NaN, 2, 3]);
  });

  it('skips leading NaNs in the input', () => {
    expect(sma([NaN, NaN, 2, 4], 2)).toEqual([NaN, NaN, NaN, 3]);
  });

  it('returns all NaN when the series is shorter than the period', () => {
    expect(ema([1, 2], 5).every(Number.isNaN)).toBe(true);
    expect(macd([1, 2, 3], 12, 26, 9).macd.every(Number.isNaN)).toBe(true);
  });
});

describe('flat input', () => {
  const flat = new Array(40).fill(100);
  it('gives neutral oscillators instead of TA-Lib zeros', () => {
    expect(rsi(flat, 14)[39]).toBe(50);
    expect(stochRsi(flat, 14, 14, 3, 3).k[39]).toBe(50);
    expect(willr(flat, flat, flat, 14)[39]).toBe(-50);
  });
  it('volume profile puts everything in one bin', () => {
    const vp = volumeProfile(flat, flat, flat, 20, 10, 0.7)!;
    expect(vp.bins[0]!.volume).toBe(2000);
  });
});

describe('vwap', () => {
  it('resets at each period and weights by volume', () => {
    const r = vwap([10, 20, 30], [10, 20, 30], [10, 20, 30], [1, 3, 1], [0, 0, 1]);
    expect(r.vwap).toEqual([10, 17.5, 30]);
    expect(r.stdDev[1]).toBeCloseTo(Math.sqrt((1 * 7.5 ** 2 + 3 * 2.5 ** 2) / 4), 12);
    expect(r.stdDev[2]).toBe(0);
  });
});

describe('clusterLevels', () => {
  it('merges nearby swing points and drops single touches', () => {
    const levels = clusterLevels(
      [
        { index: 1, price: 100 },
        { index: 5, price: 100.4 },
        { index: 9, price: 105 },
        { index: 12, price: 110 },
        { index: 20, price: 110.2 },
      ],
      0.5,
      2,
    );
    expect(levels).toEqual([
      { price: 100.2, touches: 2, lastIndex: 5 },
      { price: 110.1, touches: 2, lastIndex: 20 },
    ]);
  });
});

describe('statistics', () => {
  it('Hurst ranks persistent > random > anti-persistent returns, NaN when too short', () => {
    // Deterministic noise (LCG) fed through AR(1) filters with positive / zero / negative φ.
    const series = (phi: number) => {
      let seed = 12345;
      const noise = () => {
        seed = (seed * 1103515245 + 12345) % 2 ** 31;
        return seed / 2 ** 31 - 0.5;
      };
      let r = 0;
      let price = 100;
      return Array.from({ length: 600 }, () => {
        r = phi * r + 0.01 * noise();
        price *= Math.exp(r);
        return price;
      });
    };
    const persistent = hurstExponent(series(0.7), 512, 8);
    const random = hurstExponent(series(0), 512, 8);
    const antiPersistent = hurstExponent(series(-0.7), 512, 8);
    expect(persistent).toBeGreaterThan(random);
    expect(random).toBeGreaterThan(antiPersistent);
    // Bias-corrected: independent returns read close to 0.5, not ≈0.6.
    expect(Math.abs(random - 0.5)).toBeLessThan(0.08);
    expect(hurstExponent([1, 2, 3], 128, 8)).toBeNaN();
  });
  it('logGamma matches known values', () => {
    expect(logGamma(5)).toBeCloseTo(Math.log(24), 12);
    expect(logGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 12);
    expect(logGamma(31.5)).toBeCloseTo(76.37119786778278, 10); // Python math.lgamma(31.5)
  });
  it('percentileRank ranks the latest value', () => {
    expect(percentileRank([1, 2, 3, 4, 5], 5)).toBe(1);
    expect(percentileRank([5, 4, 3, 2, 1], 5)).toBe(0);
  });
});
