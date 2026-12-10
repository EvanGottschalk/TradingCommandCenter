import type { TimeframeId } from '@tcc/config/timeframes';

export type { TimeframeId } from '@tcc/config/timeframes';

/** What a score, panel or forecast is about. */
export type Subject =
  { kind: 'market' } | { kind: 'group'; id: string } | { kind: 'asset'; symbol: string };

/** One OHLCV candle. `ts` is the candle open time in epoch milliseconds (UTC). */
export interface Candle {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** A score for one subject on one timeframe, on the configured 0–100 scale. */
export interface ScoreReading {
  subject: Subject;
  timeframe: TimeframeId;
  value: number;
  confidence: number; // 0–1: how much the score's components agree
  computedAt: number; // epoch ms
}
