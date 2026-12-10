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

// Candle intervals stored/aggregated (1m is the base hypertable; others are continuous aggregates).
export const CANDLE_INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
export type CandleInterval = (typeof CANDLE_INTERVALS)[number];
