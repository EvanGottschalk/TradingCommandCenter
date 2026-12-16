// Loads candles for the Forecast Tool and runs @tcc/core's forecast() (Plans/5 §4). Used by the
// web's /api/forecast route; the worker uses the same loader for journal resolution.
import {
  forecast,
  forecastInterval,
  type Candle,
  type ForecastFailure,
  type ForecastRequest,
  type ForecastResult,
} from '@tcc/core';
import type { AssetClass } from '@tcc/config/assets';
import { FORECAST } from '@tcc/config/forecast';
import type { CandleInterval } from '@tcc/config/timeframes';
import type { Db } from '../client';
import { loadHistory, type MarketDirectory, type SymbolInfo } from '../market';

export interface ForecastSources {
  market: MarketDirectory;
  db: Db | null;
}

export interface ForecastResponse {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  stale: boolean;
  equitiesUnavailable: boolean;
  result: ForecastResult;
  computedAt: number;
}

export type ForecastResponseOutcome =
  { ok: true; body: ForecastResponse } | { ok: false; reason: 'unknown' | ForecastFailure };

/** Candles of a symbol (null when it can't be resolved or has no provider). */
export async function loadForecastBars(
  src: ForecastSources,
  symbol: string,
  interval: CandleInterval,
  limit: number,
): Promise<{ info: SymbolInfo; candles: Candle[]; stale: boolean } | null> {
  const info = await src.market.resolve(symbol);
  const provider = info ? src.market.provider(info.venue) : undefined;
  if (!info || !provider) return null;
  const h = await loadHistory(src.db, provider, info, interval, limit);
  return { info, candles: h.candles, stale: h.stale };
}

/** FNV-1a of the inputs: the same question gets the same simulation seed. */
function seedOf(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export async function buildForecastResponse(
  src: ForecastSources,
  symbol: string,
  request: ForecastRequest,
): Promise<ForecastResponseOutcome> {
  const interval = forecastInterval(request.horizonMs);
  if (!interval) return { ok: false, reason: 'horizon' };
  const loaded = await loadForecastBars(src, symbol, interval, FORECAST.historyBars);
  if (!loaded) return { ok: false, reason: 'unknown' };
  const out = forecast({
    bars: loaded.candles,
    interval,
    request,
    nowMs: Date.now(),
    seed: seedOf(
      `${loaded.info.symbol}|${request.question}|${request.lower}|${request.upper}|${request.horizonMs}`,
    ),
  });
  if (!out.ok) return out;
  return {
    ok: true,
    body: {
      symbol: loaded.info.symbol,
      name: loaded.info.name,
      assetClass: loaded.info.assetClass as AssetClass,
      stale: loaded.stale,
      equitiesUnavailable: src.market.equitiesUnavailable(),
      result: out.result,
      computedAt: Date.now(),
    },
  };
}
