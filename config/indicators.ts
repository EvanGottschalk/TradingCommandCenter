// Technical-analysis indicator settings (Plans/1 - Initial Development Plan.md §5.1).
// Used by packages/core/src/technical.ts (Technical Sentiment readings) and the Price Chart
// overlays. The indicator functions themselves (packages/core/src/indicators) take every
// parameter explicitly, so tests and the reference-value script can pass their own.

import type { AssetClass } from './assets';
import type { CandleInterval } from './timeframes';

export const INDICATOR_PARAMS = {
  emaStack: [9, 21, 50, 200], // Trend MA stack, fastest first
  macd: { fast: 12, slow: 26, signal: 9 },
  adx: { period: 14 },
  supertrend: { period: 10, multiplier: 3 },
  ichimoku: { conversion: 9, base: 26, spanB: 52, displacement: 26 },
  linregSlope: { period: 20 },
  rsi: { period: 14 },
  stochRsi: { rsiPeriod: 14, stochPeriod: 14, smoothK: 3, smoothD: 3 },
  roc: { period: 10 },
  willr: { period: 14 },
  atr: { period: 14 },
  bollinger: { period: 20, stdDev: 2 },
  keltner: { emaPeriod: 20, atrPeriod: 10, multiplier: 2 },
  realizedVol: { period: 20 },
  vwap: { bandStdDevs: [1, 2] },
  obvSlope: { period: 20 }, // Regression slope of OBV, for the flow reading
  mfi: { period: 14 },
  cmf: { period: 20 },
  volumeProfile: { lookbackBars: 200, bins: 24, valueAreaPct: 0.7 },
  swings: { left: 5, right: 5 }, // Fractal width: bars on each side a swing must exceed
  supportResistance: { clusterAtr: 0.5, minTouches: 2, maxLevels: 3 }, // Levels on each side
  openingRange: { minutes: 30 },
  zscore: { period: 20 },
  hurst: { window: 128, minChunk: 8 },
  autocorrelation: { lag: 1, window: 100 },
  bandwidthRank: { lookback: 100 }, // Bollinger bandwidth percentile → volatility regime
} as const;

// Reading thresholds used to tag a reading bullish / bearish / neutral (raw readings, not
// scores; component weights come in Phase 4 via config/scoring.ts).
export const INDICATOR_THRESHOLDS = {
  rsi: { overbought: 70, oversold: 30, neutralBand: 5 }, // 45–55 = no momentum either way
  emaStack: { aligned: 2 }, // Net ordered pairs (of 3) needed to call the stack bullish/bearish
  linregSlope: { flatAtr: 0.5 }, // |slope × period| below this many ATRs = flat
  stochRsi: { overbought: 80, oversold: 20 },
  willr: { overbought: -20, oversold: -80 },
  mfi: { overbought: 80, oversold: 20 },
  adx: { trending: 25, weak: 20 },
  cmf: { flow: 0.05 }, // |CMF| above this = meaningful buying/selling pressure
  zscore: { stretched: 2 },
  hurst: { trending: 0.55, meanReverting: 0.45 },
  autocorrelation: { meaningful: 0.1 },
  bandwidthRank: { expanded: 0.8, compressed: 0.2 }, // Percentile of current BB bandwidth
} as const;

// Technical Sentiment needs at least this many bars to show readings, and lists what changed
// compared with the reading this many bars ago.
export const TECHNICAL_READINGS = {
  minBars: 30,
  changeLookbackBars: 3,
} as const;

// Session / anchor periods for VWAP, pivots and opening range. The anchor depends on the
// chart interval: intraday bars → day, 4h → week, 1d → month.
export const ANCHOR_PERIODS = ['day', 'week', 'month'] as const;
export type AnchorPeriod = (typeof ANCHOR_PERIODS)[number];

export const INTERVAL_ANCHOR: Record<CandleInterval, AnchorPeriod> = {
  '1m': 'day',
  '5m': 'day',
  '15m': 'day',
  '1h': 'day',
  '4h': 'week',
  '1d': 'month',
};

// Opening range only makes sense on bars shorter than the range itself.
export const OPENING_RANGE_INTERVALS: readonly CandleInterval[] = ['1m', '5m', '15m'];

// Time zone that defines a "day" per asset class (crypto trades 24/7 on UTC days; US equities
// on New York trading days).
export const SESSION_TIME_ZONE: Partial<Record<AssetClass, string>> & { default: string } = {
  default: 'UTC',
  crypto: 'UTC',
  equity: 'America/New_York',
  etf: 'America/New_York',
};

// Annualization for realized volatility: trading days per year and hours per trading day.
export const ANNUALIZATION: Partial<Record<AssetClass, { days: number; hoursPerDay: number }>> & {
  default: { days: number; hoursPerDay: number };
} = {
  default: { days: 365, hoursPerDay: 24 },
  crypto: { days: 365, hoursPerDay: 24 },
  equity: { days: 252, hoursPerDay: 6.5 },
  etf: { days: 252, hoursPerDay: 6.5 },
};

// Candle interval the Technical Sentiment panel reads for each timeframe (Scalp uses the faster
// of its two intervals; Swing the 4h — the 1d is the backdrop the Phase 4 score adds).
export const TECHNICAL_INTERVAL = {
  scalp: '5m',
  intraday: '1h',
  swing: '4h',
} as const satisfies Record<string, CandleInterval>;

// Price Chart overlays (main pane) and indicator panes (below the price).
export const CHART_OVERLAYS = [
  'ema',
  'bollinger',
  'keltner',
  'vwap',
  'supertrend',
  'ichimoku',
  'pivots',
  'supportResistance',
] as const;
export type ChartOverlayId = (typeof CHART_OVERLAYS)[number];

export const CHART_PANES = ['rsi', 'macd', 'stochRsi', 'adx', 'atr', 'obv'] as const;
export type ChartPaneId = (typeof CHART_PANES)[number];

export const DEFAULT_CHART_OVERLAYS: readonly ChartOverlayId[] = ['ema', 'vwap'];
export const DEFAULT_CHART_PANES: readonly ChartPaneId[] = [];
