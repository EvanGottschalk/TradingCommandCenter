// Scored timeframes (see Plans/1 - Initial Development Plan.md §5.2).
// Used by packages/core (Timeframe type) and, from Phase 1, the panel timeframe chips.

export const TIMEFRAMES = {
  scalp: {
    label: 'Scalp',
    description: 'Next 1–2 hours',
    candleIntervals: ['5m', '15m'],
  },
  intraday: {
    label: 'Intraday',
    description: 'Rest of the session / day',
    candleIntervals: ['1h'],
  },
  swing: {
    label: 'Swing',
    description: 'Higher-timeframe backdrop',
    candleIntervals: ['4h', '1d'],
  },
} as const;

export type TimeframeId = keyof typeof TIMEFRAMES;

export const DEFAULT_TIMEFRAME: TimeframeId = 'intraday';

// Candle intervals stored in the `candles` hypertable and offered by the Price Chart.
export const CANDLE_INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
export type CandleInterval = (typeof CANDLE_INTERVALS)[number];

// Length of each interval in seconds (UTC-aligned buckets).
export const INTERVAL_SECONDS: Record<CandleInterval, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '4h': 14_400,
  '1d': 86_400,
};

// Short labels for the chart's interval switcher.
export const INTERVAL_LABELS: Record<CandleInterval, string> = {
  '1m': '1m',
  '5m': '5m',
  '15m': '15m',
  '1h': '1H',
  '4h': '4H',
  '1d': '1D',
};
