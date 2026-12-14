// Alpaca Market Data: US equities/ETFs (low-cost equity tier, decision 2026-12-09).
// Enabled only when ALPACA_API_KEY and ALPACA_API_SECRET are set.
import type { Candle } from '@tcc/core';
import { ALPACA } from '@tcc/config/data_providers';
import { INTERVAL_SECONDS, type CandleInterval } from '@tcc/config/timeframes';
import { getJson } from './http';
import type { CandleRequest, MarketDataProvider, SymbolInfo } from './types';

interface AlpacaBar {
  t: string; // RFC 3339
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

interface AlpacaAsset {
  symbol: string;
  name: string;
  status: string;
  tradable: boolean;
  class: string;
}

export interface AlpacaCredentials {
  key: string | undefined;
  secret: string | undefined;
}

export function parseAlpacaBars(raw: readonly AlpacaBar[]): Candle[] {
  return raw
    .map((b) => ({ ts: Date.parse(b.t), open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v }))
    .filter((c) => Number.isFinite(c.ts))
    .sort((a, b) => a.ts - b.ts);
}

export function parseAlpacaAssets(raw: readonly AlpacaAsset[]): SymbolInfo[] {
  return raw
    .filter(
      (a) => a.status === ALPACA.tradableStatus && a.tradable && a.class === ALPACA.assetClass,
    )
    .map((a) => ({
      symbol: a.symbol,
      name: a.name,
      assetClass: 'equity' as const,
      venue: ALPACA.venue,
      providerSymbol: a.symbol,
      quoteCurrency: ALPACA.quoteCurrency,
    }));
}

// Equity markets trade ~6.5h a day, 5 days a week; widen the lookback so `limit` bars fit.
const lookbackFactor = (interval: CandleInterval) => (interval === '1d' ? 1.6 : 6);

export class AlpacaProvider implements MarketDataProvider {
  readonly venue = ALPACA.venue;

  constructor(private readonly creds: AlpacaCredentials) {}

  available() {
    return Boolean(this.creds.key && this.creds.secret);
  }

  private headers() {
    return {
      [ALPACA.keyHeader]: this.creds.key ?? '',
      [ALPACA.secretHeader]: this.creds.secret ?? '',
    };
  }

  async listSymbols(): Promise<SymbolInfo[]> {
    if (!this.available()) return [];
    const url = `${ALPACA.assetsUrl}?status=${ALPACA.tradableStatus}&asset_class=${ALPACA.assetClass}`;
    return parseAlpacaAssets(await getJson<AlpacaAsset[]>(this.venue, url, this.headers()));
  }

  async getCandles(
    symbol: string,
    interval: CandleInterval,
    req: CandleRequest,
  ): Promise<Candle[]> {
    if (!this.available()) return [];
    const endMs = req.endMs ?? Date.now();
    const startMs =
      endMs - req.limit * INTERVAL_SECONDS[interval] * 1000 * lookbackFactor(interval);
    const limit = Math.min(req.limit, ALPACA.maxBarsPerRequest);
    const url =
      `${ALPACA.dataBase}/stocks/${encodeURIComponent(symbol)}/bars?timeframe=${ALPACA.timeframe[interval]}` +
      `&start=${new Date(startMs).toISOString()}&end=${new Date(endMs).toISOString()}` +
      `&limit=${limit}&feed=${ALPACA.feed}&sort=desc&adjustment=split`;
    const res = await getJson<{ bars: AlpacaBar[] | null }>(this.venue, url, this.headers());
    return parseAlpacaBars(res.bars ?? []);
  }
}
