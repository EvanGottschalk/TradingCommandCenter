// Candle arithmetic shared by the worker (live 1m bars) and the browser (live chart bar).
// All times are epoch milliseconds, UTC. Buckets are aligned to the Unix epoch, so 1d bars start
// at 00:00 UTC and 4h bars at 00/04/08/12/16/20 UTC (matching Coinbase and Alpaca).
import type { Candle } from './types';

/** Trades for one symbol, batched over a short window (what the worker publishes). */
export interface TradeBatch {
  symbol: string;
  /** Time of the last trade in the batch (epoch ms). */
  ts: number;
  /** Price of the last trade. */
  price: number;
  high: number;
  low: number;
  volume: number;
  count: number;
}

/** Start of the bucket containing `ts` for an interval of `intervalSec` seconds. */
export function bucketStart(ts: number, intervalSec: number): number {
  const ms = intervalSec * 1000;
  return Math.floor(ts / ms) * ms;
}

/** Roll finer candles (sorted ascending) up into `intervalSec` buckets. */
export function aggregateCandles(candles: readonly Candle[], intervalSec: number): Candle[] {
  const out: Candle[] = [];
  for (const c of candles) {
    const start = bucketStart(c.ts, intervalSec);
    const last = out[out.length - 1];
    if (last && last.ts === start) {
      last.high = Math.max(last.high, c.high);
      last.low = Math.min(last.low, c.low);
      last.close = c.close;
      last.volume += c.volume;
    } else {
      out.push({
        ts: start,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    }
  }
  return out;
}

/**
 * Apply a trade batch to the latest bar. Returns the updated (or new) bar and whether it starts a
 * new bucket. Batches older than `last` are ignored (returns `last` unchanged).
 */
export function applyTradeBatch(
  last: Candle | undefined,
  batch: TradeBatch,
  intervalSec: number,
): { bar: Candle; isNew: boolean } | null {
  const start = bucketStart(batch.ts, intervalSec);
  if (last && start < last.ts) return null;
  if (last && start === last.ts) {
    return {
      isNew: false,
      bar: {
        ts: last.ts,
        open: last.open,
        high: Math.max(last.high, batch.high, batch.price),
        low: Math.min(last.low, batch.low, batch.price),
        close: batch.price,
        volume: last.volume + batch.volume,
      },
    };
  }
  // First trade of a new bucket: open at the previous close when we have one, so bars join up.
  const open = last ? last.close : batch.price;
  return {
    isNew: true,
    bar: {
      ts: start,
      open,
      high: Math.max(open, batch.high, batch.price),
      low: Math.min(open, batch.low, batch.price),
      close: batch.price,
      volume: batch.volume,
    },
  };
}

/** Merge two candle lists by `ts` (later list wins on ties); result sorted ascending. */
export function mergeCandles(base: readonly Candle[], updates: readonly Candle[]): Candle[] {
  const byTs = new Map<number, Candle>();
  for (const c of base) byTs.set(c.ts, c);
  for (const c of updates) byTs.set(c.ts, c);
  return [...byTs.values()].sort((a, b) => a.ts - b.ts);
}
