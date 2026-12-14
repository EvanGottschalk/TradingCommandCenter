// Price Chart indicator plots: turns candles + the chosen overlays/panes into lines, guide lines
// and price levels. Pure (no chart calls), so it is unit-tested; PriceChartBody draws the result.

import * as ind from '@tcc/core';
import type { Candle } from '@tcc/core';
import type { AssetClass } from '@tcc/config/assets';
import {
  CHART_OVERLAYS,
  CHART_PANES,
  DEFAULT_CHART_OVERLAYS,
  DEFAULT_CHART_PANES,
  INDICATOR_PARAMS as P,
  INDICATOR_THRESHOLDS as T,
  INTERVAL_ANCHOR,
  SESSION_TIME_ZONE,
  type ChartOverlayId,
  type ChartPaneId,
} from '@tcc/config/indicators';
import { INDICATOR_COLORS as K } from '@tcc/config/theme';
import type { CandleInterval } from '@tcc/config/timeframes';
import { CHART_INDICATOR_TEXT } from '@tcc/config/ui_text';

export type PlotPane = 'price' | ChartPaneId;

export interface PlotLine {
  key: string;
  pane: PlotPane;
  type: 'line' | 'histogram';
  color: string;
  /** Per-bar colors (histogram bars, Supertrend up/down). */
  colors?: string[];
  width: 1 | 2;
  dashed?: boolean;
  /** Draw as steps (levels that hold for a whole period, e.g. pivots). */
  steps?: boolean;
  /** One value per bar; NaN leaves a gap. */
  values: number[];
  /** Shift forward by this many bars (Ichimoku leading spans). */
  offset?: number;
}

export interface PlotGuide {
  pane: ChartPaneId;
  price: number;
}

export interface PlotLevel {
  key: string;
  price: number;
  color: string;
  title: string;
}

export interface PlotSet {
  lines: PlotLine[];
  guides: PlotGuide[];
  levels: PlotLevel[];
}

export interface PlotContext {
  interval: CandleInterval;
  assetClass: AssetClass | string;
}

/** Leave a gap on the first bar of each period so lines don't join across periods. */
function breakAt(values: number[], keys: readonly number[]): number[] {
  return values.map((v, i) => (i > 0 && keys[i] !== keys[i - 1] ? NaN : v));
}

/** Active panes in display order (pane index = position + 1; the price pane is 0). */
export function orderedPanes(panes: readonly ChartPaneId[]): ChartPaneId[] {
  return CHART_PANES.filter((p) => panes.includes(p));
}

export function buildPlots(
  bars: readonly Candle[],
  ctx: PlotContext,
  overlays: readonly ChartOverlayId[],
  panes: readonly ChartPaneId[],
): PlotSet {
  const set: PlotSet = { lines: [], guides: [], levels: [] };
  if (!bars.length) return set;
  const s = ind.toSeries(bars);
  const { high, low, close, volume } = s;
  const timeZone = SESSION_TIME_ZONE[ctx.assetClass as AssetClass] ?? SESSION_TIME_ZONE.default;
  let keysCache: number[] | null = null;
  const keys = () => (keysCache ??= ind.periodKeys(s.ts, INTERVAL_ANCHOR[ctx.interval], timeZone));
  const line = (l: Omit<PlotLine, 'type' | 'width'> & Partial<PlotLine>) =>
    set.lines.push({ type: 'line', width: 1, ...l });

  // ---- Price pane --------------------------------------------------------------------------
  if (overlays.includes('ema')) {
    P.emaStack.forEach((period, k) =>
      line({
        key: `ema${period}`,
        pane: 'price',
        color: K.emaStack[k] ?? K.oscillator,
        values: ind.ema(close, period),
      }),
    );
  }
  if (overlays.includes('bollinger')) {
    const bb = ind.bollinger(close, P.bollinger.period, P.bollinger.stdDev);
    line({ key: 'bbUpper', pane: 'price', color: K.bollinger, values: bb.upper });
    line({
      key: 'bbMiddle',
      pane: 'price',
      color: K.bollingerMiddle,
      dashed: true,
      values: bb.middle,
    });
    line({ key: 'bbLower', pane: 'price', color: K.bollinger, values: bb.lower });
  }
  if (overlays.includes('keltner')) {
    const kc = ind.keltner(
      high,
      low,
      close,
      P.keltner.emaPeriod,
      P.keltner.atrPeriod,
      P.keltner.multiplier,
    );
    line({ key: 'kcUpper', pane: 'price', color: K.keltner, dashed: true, values: kc.upper });
    line({ key: 'kcLower', pane: 'price', color: K.keltner, dashed: true, values: kc.lower });
  }
  if (overlays.includes('vwap')) {
    const vw = ind.vwap(high, low, close, volume, keys());
    line({ key: 'vwap', pane: 'price', color: K.vwap, width: 2, values: breakAt(vw.vwap, keys()) });
    for (const k of P.vwap.bandStdDevs) {
      const up = vw.vwap.map((v, i) => v + k * vw.stdDev[i]!);
      const down = vw.vwap.map((v, i) => v - k * vw.stdDev[i]!);
      line({
        key: `vwapUp${k}`,
        pane: 'price',
        color: K.vwapBands,
        dashed: true,
        values: breakAt(up, keys()),
      });
      line({
        key: `vwapDown${k}`,
        pane: 'price',
        color: K.vwapBands,
        dashed: true,
        values: breakAt(down, keys()),
      });
    }
  }
  if (overlays.includes('supertrend')) {
    const st = ind.supertrend(high, low, close, P.supertrend.period, P.supertrend.multiplier);
    line({
      key: 'supertrend',
      pane: 'price',
      color: K.supertrendUp,
      width: 2,
      // Gap where the trend flips, so the line jumps between bands instead of joining them.
      values: st.line.map((v, i) => (i > 0 && st.trend[i] !== st.trend[i - 1] ? NaN : v)),
      colors: st.trend.map((t) => (t === 1 ? K.supertrendUp : K.supertrendDown)),
    });
  }
  if (overlays.includes('ichimoku')) {
    const ich = ind.ichimoku(
      high,
      low,
      P.ichimoku.conversion,
      P.ichimoku.base,
      P.ichimoku.spanB,
      P.ichimoku.displacement,
    );
    const offset = ich.displacement - 1;
    line({ key: 'tenkan', pane: 'price', color: K.ichimokuTenkan, values: ich.tenkan });
    line({ key: 'kijun', pane: 'price', color: K.ichimokuKijun, values: ich.kijun });
    line({ key: 'spanA', pane: 'price', color: K.ichimokuSpanA, values: ich.spanA, offset });
    line({ key: 'spanB', pane: 'price', color: K.ichimokuSpanB, values: ich.spanB, offset });
  }
  if (overlays.includes('pivots')) {
    const pv = ind.pivots(high, low, close, keys());
    const pivotLines = [
      ['p', 'pivot', K.pivot],
      ['r1', 'pivotR1', K.resistance],
      ['r2', 'pivotR2', K.resistance],
      ['s1', 'pivotS1', K.support],
      ['s2', 'pivotS2', K.support],
    ] as const;
    for (const [field, key, color] of pivotLines) {
      line({
        key,
        pane: 'price',
        color,
        dashed: true,
        steps: true,
        values: breakAt(pv[field], keys()),
      });
      const v = pv[field][pv[field].length - 1]!;
      if (Number.isFinite(v)) {
        set.levels.push({ key, price: v, color, title: CHART_INDICATOR_TEXT.levelTitles[key] });
      }
    }
  }
  if (overlays.includes('supportResistance')) {
    const atrNow = ind.atr(high, low, close, P.atr.period)[close.length - 1]!;
    if (Number.isFinite(atrNow)) {
      const sw = ind.swings(high, low, P.swings.left, P.swings.right);
      const levels = ind.clusterLevels(
        [...sw.highs, ...sw.lows],
        P.supportResistance.clusterAtr * atrNow,
        P.supportResistance.minTouches,
      );
      const c = close[close.length - 1]!;
      const below = levels.filter((l) => l.price < c).slice(-P.supportResistance.maxLevels);
      const above = levels.filter((l) => l.price >= c).slice(0, P.supportResistance.maxLevels);
      below.forEach((l, k) =>
        set.levels.push({
          key: `support${k}`,
          price: l.price,
          color: K.support,
          title: `${CHART_INDICATOR_TEXT.levelTitles.support}×${l.touches}`,
        }),
      );
      above.forEach((l, k) =>
        set.levels.push({
          key: `resistance${k}`,
          price: l.price,
          color: K.resistance,
          title: `${CHART_INDICATOR_TEXT.levelTitles.resistance}×${l.touches}`,
        }),
      );
    }
  }

  // ---- Indicator panes ---------------------------------------------------------------------
  for (const pane of orderedPanes(panes)) {
    switch (pane) {
      case 'rsi':
        line({ key: 'rsi', pane, color: K.oscillator, values: ind.rsi(close, P.rsi.period) });
        set.guides.push({ pane, price: T.rsi.overbought }, { pane, price: T.rsi.oversold });
        break;
      case 'macd': {
        const m = ind.macd(close, P.macd.fast, P.macd.slow, P.macd.signal);
        set.lines.push({
          key: 'macdHist',
          pane,
          type: 'histogram',
          width: 1,
          color: K.histogramUp,
          values: m.histogram,
          colors: m.histogram.map((h) => (h >= 0 ? K.histogramUp : K.histogramDown)),
        });
        line({ key: 'macd', pane, color: K.oscillator, values: m.macd });
        line({ key: 'macdSignal', pane, color: K.oscillatorSignal, values: m.signal });
        set.guides.push({ pane, price: 0 });
        break;
      }
      case 'stochRsi': {
        const sr = ind.stochRsi(
          close,
          P.stochRsi.rsiPeriod,
          P.stochRsi.stochPeriod,
          P.stochRsi.smoothK,
          P.stochRsi.smoothD,
        );
        line({ key: 'stochK', pane, color: K.oscillator, values: sr.k });
        line({ key: 'stochD', pane, color: K.oscillatorSignal, values: sr.d });
        set.guides.push(
          { pane, price: T.stochRsi.overbought },
          { pane, price: T.stochRsi.oversold },
        );
        break;
      }
      case 'adx': {
        const d = ind.dmi(high, low, close, P.adx.period);
        line({ key: 'adx', pane, color: K.oscillator, width: 2, values: d.adx });
        line({ key: 'plusDi', pane, color: K.oscillatorAlt, values: d.plusDi });
        line({ key: 'minusDi', pane, color: K.oscillatorSignal, values: d.minusDi });
        set.guides.push({ pane, price: T.adx.trending });
        break;
      }
      case 'atr':
        line({
          key: 'atr',
          pane,
          color: K.oscillator,
          values: ind.atr(high, low, close, P.atr.period),
        });
        break;
      case 'obv':
        line({ key: 'obv', pane, color: K.oscillator, values: ind.obv(close, volume) });
        break;
    }
  }
  return set;
}

/** A Price Chart panel's chosen overlays and panes (its saved settings, else the defaults). */
export function chartIndicators(settings: Record<string, unknown>): {
  overlays: ChartOverlayId[];
  panes: ChartPaneId[];
} {
  const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: readonly T[]) =>
    Array.isArray(value)
      ? allowed.filter((id) => (value as unknown[]).includes(id))
      : [...fallback];
  return {
    overlays: pick(settings.overlays, CHART_OVERLAYS, DEFAULT_CHART_OVERLAYS),
    panes: pick(settings.panes, CHART_PANES, DEFAULT_CHART_PANES),
  };
}

/** Timestamp (ms) for bar index `i`, extrapolating past the last bar by the interval. */
export function barTime(ts: readonly number[], i: number, intervalMs: number): number {
  if (i < ts.length) return ts[i]!;
  return ts[ts.length - 1]! + (i - (ts.length - 1)) * intervalMs;
}
