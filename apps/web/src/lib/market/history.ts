'use client';

import type { Candle } from '@tcc/core';
import { API_ROUTES, type ApiErrorCode } from '@tcc/config/api_routes';
import type { CandleInterval } from '@tcc/config/timeframes';

export interface CandleHistory {
  symbol: string;
  name: string;
  assetClass: string;
  venue: string;
  interval: CandleInterval;
  candles: Candle[];
  stale: boolean;
}

export class HistoryError extends Error {
  constructor(
    readonly code: ApiErrorCode | 'network',
    readonly equitiesUnavailable = false,
  ) {
    super(code);
  }
}

// Identical concurrent requests (e.g. two charts on BTC 1h) share one fetch.
const inflight = new Map<string, Promise<CandleHistory>>();

export function fetchCandles(symbol: string, interval: CandleInterval): Promise<CandleHistory> {
  const key = `${symbol}|${interval}`;
  const existing = inflight.get(key);
  if (existing) return existing;
  const p = (async () => {
    let res: Response;
    try {
      res = await fetch(
        `${API_ROUTES.candles}?symbol=${encodeURIComponent(symbol)}&interval=${interval}`,
      );
    } catch {
      throw new HistoryError('network');
    }
    const body = (await res.json().catch(() => ({}))) as Partial<CandleHistory> & {
      code?: ApiErrorCode;
      equitiesUnavailable?: boolean;
    };
    if (!res.ok) throw new HistoryError(body.code ?? 'provider', !!body.equitiesUnavailable);
    return body as CandleHistory;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
