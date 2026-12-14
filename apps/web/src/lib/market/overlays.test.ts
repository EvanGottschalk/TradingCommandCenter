import { describe, expect, it } from 'vitest';
import type { Candle } from '@tcc/core';
import { DEFAULT_CHART_OVERLAYS } from '@tcc/config/indicators';
import { barTime, buildPlots, chartIndicators, orderedPanes } from './overlays';

const HOUR = 3_600_000;
const bars: Candle[] = Array.from({ length: 300 }, (_, i) => {
  const close = 100 + 10 * Math.sin(i / 15); // Repeating swings, so S/R levels form
  return {
    ts: Date.UTC(2026, 10, 1) + i * HOUR,
    open: close - 0.3,
    high: close + 0.8,
    low: close - 0.9,
    close,
    volume: 50 + (i % 7),
  };
});
const ctx = { interval: '1h', assetClass: 'crypto' } as const;

describe('chartIndicators', () => {
  it('uses defaults when nothing is saved and ignores unknown ids', () => {
    expect(chartIndicators({}).overlays).toEqual([...DEFAULT_CHART_OVERLAYS]);
    expect(chartIndicators({ overlays: ['vwap', 'bogus'], panes: ['macd', 'rsi'] })).toEqual({
      overlays: ['vwap'],
      panes: ['rsi', 'macd'],
    });
    expect(chartIndicators({ overlays: [], panes: [] })).toEqual({ overlays: [], panes: [] });
  });
});

describe('buildPlots', () => {
  it('builds one line per value series with values for every bar', () => {
    const plots = buildPlots(bars, ctx, ['ema', 'vwap', 'ichimoku'], ['rsi', 'macd']);
    const keys = plots.lines.map((l) => l.key);
    expect(keys).toContain('ema200');
    expect(keys).toContain('vwapUp2');
    expect(keys).toContain('macdHist');
    for (const l of plots.lines) expect(l.values).toHaveLength(bars.length);
    expect(plots.lines.find((l) => l.key === 'spanA')!.offset).toBe(25);
    expect(plots.guides.filter((g) => g.pane === 'rsi').map((g) => g.price)).toEqual([70, 30]);
  });

  it('breaks VWAP at each new day', () => {
    const vwap = buildPlots(bars, ctx, ['vwap'], []).lines.find((l) => l.key === 'vwap')!;
    expect(vwap.values[24]).toBeNaN(); // 2026-11-02 00:00 UTC
    expect(vwap.values[25]).not.toBeNaN();
  });

  it('adds current pivot and support/resistance levels', () => {
    const { levels } = buildPlots(bars, ctx, ['pivots', 'supportResistance'], []);
    expect(levels.some((l) => l.key === 'pivot')).toBe(true);
    expect(levels.some((l) => l.key.startsWith('support') || l.key.startsWith('resistance'))).toBe(
      true,
    );
  });

  it('returns nothing for no bars', () => {
    expect(buildPlots([], ctx, ['ema'], ['rsi'])).toEqual({ lines: [], guides: [], levels: [] });
  });
});

describe('helpers', () => {
  it('orders panes and extrapolates times', () => {
    expect(orderedPanes(['obv', 'rsi'])).toEqual(['rsi', 'obv']);
    expect(barTime([1000, 2000], 1, 1000)).toBe(2000);
    expect(barTime([1000, 2000], 4, 1000)).toBe(5000);
  });
});
