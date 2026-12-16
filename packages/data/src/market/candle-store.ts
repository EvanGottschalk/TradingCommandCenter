// Candle history: Postgres is a cache in front of the provider. A request reads stored bars, then
// fetches only what's missing (at least the last couple of bars, so the forming bar is current).
import { and, desc, eq, sql } from 'drizzle-orm';
import { bucketStart, mergeCandles, type Candle } from '@tcc/core';
import { MARKET_DATA } from '@tcc/config/data_providers';
import { INTERVAL_SECONDS, type CandleInterval } from '@tcc/config/timeframes';
import type { Db } from '../client';
import { assets, candles } from '../schema';
import type { MarketDataProvider, SymbolInfo } from './types';
import { createLogger } from '@tcc/node-utils/logger';

const log = createLogger('candles');

let cacheDownUntil = 0;

/** Bars always re-fetched from the provider (the forming bar and the one before it). */
const TAIL_BARS = 2;
const UPSERT_BATCH = 500;

/** Asset row id for a resolved symbol, creating the row on first use. */
export async function ensureAsset(db: Db, info: SymbolInfo): Promise<number> {
  const [row] = await db
    .insert(assets)
    .values({
      symbol: info.symbol,
      assetClass: info.assetClass,
      name: info.name,
      quoteCurrency: info.quoteCurrency,
      primaryVenue: info.venue,
      metadata: { providerSymbol: info.providerSymbol },
    })
    .onConflictDoUpdate({
      target: [assets.symbol, assets.assetClass],
      set: { name: info.name, primaryVenue: info.venue },
    })
    .returning({ id: assets.id });
  return row!.id;
}

export async function readCandles(
  db: Db,
  assetId: number,
  venue: string,
  interval: CandleInterval,
  limit: number,
): Promise<Candle[]> {
  const rows = await db
    .select()
    .from(candles)
    .where(
      and(eq(candles.assetId, assetId), eq(candles.venue, venue), eq(candles.interval, interval)),
    )
    .orderBy(desc(candles.ts))
    .limit(limit);
  return rows
    .map((r) => ({
      ts: r.ts.getTime(),
      open: r.open,
      high: r.high,
      low: r.low,
      close: r.close,
      volume: r.volume,
    }))
    .reverse();
}

export async function upsertCandles(
  db: Db,
  assetId: number,
  venue: string,
  interval: CandleInterval,
  bars: readonly Candle[],
): Promise<void> {
  for (let i = 0; i < bars.length; i += UPSERT_BATCH) {
    const chunk = bars.slice(i, i + UPSERT_BATCH).map((c) => ({
      assetId,
      venue,
      interval,
      ts: new Date(c.ts),
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    }));
    await db
      .insert(candles)
      .values(chunk)
      .onConflictDoUpdate({
        target: [candles.assetId, candles.venue, candles.interval, candles.ts],
        set: {
          open: sql`excluded.open`,
          high: sql`excluded.high`,
          low: sql`excluded.low`,
          close: sql`excluded.close`,
          volume: sql`excluded.volume`,
        },
      });
  }
}

/** How many bars to request from the provider, given what's stored. */
export function barsToFetch(
  stored: readonly Candle[],
  interval: CandleInterval,
  limit: number,
  now: number = Date.now(),
): number {
  const last = stored[stored.length - 1];
  if (!last || stored.length < limit) return limit;
  const step = INTERVAL_SECONDS[interval] * 1000;
  const missing = Math.round((bucketStart(now, INTERVAL_SECONDS[interval]) - last.ts) / step);
  return Math.min(limit, Math.max(TAIL_BARS, missing + TAIL_BARS));
}

export interface HistoryResult {
  candles: Candle[];
  /** True when the provider couldn't be reached and only stored bars are returned. */
  stale: boolean;
}

export async function loadHistory(
  db: Db | null,
  provider: MarketDataProvider,
  info: SymbolInfo,
  interval: CandleInterval,
  limit: number,
): Promise<HistoryResult> {
  let assetId: number | null = null;
  let stored: Candle[] = [];
  // After a database failure, skip the cache for a while instead of waiting on each request.
  if (db && Date.now() >= cacheDownUntil) {
    try {
      assetId = await ensureAsset(db, info);
      stored = await readCandles(db, assetId, info.venue, interval, limit);
    } catch (err) {
      cacheDownUntil = Date.now() + MARKET_DATA.cacheRetryAfterMs;
      log.warn('candle cache unavailable; using the provider only for now', err);
      assetId = null;
    }
  }
  try {
    const fetched = await provider.getCandles(info.providerSymbol, interval, {
      limit: barsToFetch(stored, interval, limit),
    });
    if (db && assetId !== null && fetched.length) {
      await upsertCandles(db, assetId, info.venue, interval, fetched).catch((err: unknown) =>
        log.warn('candle cache write failed', err),
      );
    }
    return { candles: mergeCandles(stored, fetched).slice(-limit), stale: false };
  } catch (err) {
    if (stored.length) return { candles: stored, stale: true };
    throw err;
  }
}
