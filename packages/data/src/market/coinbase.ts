// Coinbase Advanced Trade public market data: crypto price of record (decision 2026-12-09).
import { aggregateCandles, type Candle } from '@tcc/core';
import { COINBASE } from '@tcc/config/data_providers';
import { INTERVAL_SECONDS, type CandleInterval } from '@tcc/config/timeframes';
import { getJson } from './http';
import type { CandleRequest, MarketDataProvider, SymbolInfo } from './types';

interface CoinbaseCandle {
  start: string; // unix seconds
  low: string;
  high: string;
  open: string;
  close: string;
  volume: string;
}

interface CoinbaseProduct {
  product_id: string;
  base_display_symbol: string;
  base_name: string;
  quote_currency_id: string;
  status: string;
  is_disabled: boolean;
  trading_disabled: boolean;
  product_type: string;
}

export const coinbaseProductId = (symbol: string) => `${symbol}-${COINBASE.quoteCurrency}`;

/** Coinbase returns newest-first string fields; convert to ascending numeric candles. */
export function parseCoinbaseCandles(raw: readonly CoinbaseCandle[]): Candle[] {
  return raw
    .map((c) => ({
      ts: Number(c.start) * 1000,
      open: Number(c.open),
      high: Number(c.high),
      low: Number(c.low),
      close: Number(c.close),
      volume: Number(c.volume),
    }))
    .filter((c) => Number.isFinite(c.ts) && Number.isFinite(c.close))
    .sort((a, b) => a.ts - b.ts);
}

export function parseCoinbaseProducts(raw: readonly CoinbaseProduct[]): SymbolInfo[] {
  return raw
    .filter(
      (p) =>
        p.quote_currency_id === COINBASE.quoteCurrency &&
        p.product_type === COINBASE.productType &&
        p.status === COINBASE.onlineStatus &&
        !p.is_disabled &&
        !p.trading_disabled,
    )
    .map((p) => ({
      symbol: p.base_display_symbol,
      name: p.base_name,
      assetClass: 'crypto' as const,
      venue: COINBASE.venue,
      providerSymbol: p.product_id,
      quoteCurrency: COINBASE.quoteCurrency,
    }));
}

export class CoinbaseProvider implements MarketDataProvider {
  readonly venue = COINBASE.venue;

  available() {
    return true; // Public data: no key needed
  }

  async listSymbols(): Promise<SymbolInfo[]> {
    const url = `${COINBASE.restBase}/products?product_type=${COINBASE.productType}`;
    const res = await getJson<{ products: CoinbaseProduct[] }>(this.venue, url);
    return parseCoinbaseProducts(res.products ?? []);
  }

  async getCandles(
    productId: string,
    interval: CandleInterval,
    req: CandleRequest,
  ): Promise<Candle[]> {
    const source = COINBASE.derivedFrom[interval];
    if (source) {
      const ratio = INTERVAL_SECONDS[interval] / INTERVAL_SECONDS[source];
      const fine = await this.getCandles(productId, source, {
        limit: (req.limit + 1) * ratio,
        endMs: req.endMs,
      });
      return aggregateCandles(fine, INTERVAL_SECONDS[interval]).slice(-req.limit);
    }
    const granularity = COINBASE.granularity[interval];
    if (!granularity) throw new Error(`Coinbase has no granularity for ${interval}`);

    const stepSec = INTERVAL_SECONDS[interval];
    let endSec = Math.floor((req.endMs ?? Date.now()) / 1000);
    const pages: Candle[][] = [];
    let collected = 0;
    // Page backwards in windows of at most maxCandlesPerRequest bars.
    while (collected < req.limit) {
      const count = Math.min(COINBASE.maxCandlesPerRequest, req.limit - collected);
      const startSec = endSec - count * stepSec;
      const url =
        `${COINBASE.restBase}/products/${encodeURIComponent(productId)}/candles` +
        `?start=${startSec}&end=${endSec}&granularity=${granularity}&limit=${count}`;
      const res = await getJson<{ candles: CoinbaseCandle[] }>(this.venue, url);
      const page = parseCoinbaseCandles(res.candles ?? []);
      if (page.length === 0) break; // Before the product listed
      pages.unshift(page);
      collected += page.length;
      endSec = startSec - 1;
    }
    const all = pages.flat();
    // Pages can overlap at the boundary; de-duplicate by time.
    const unique = all.filter((c, i) => i === 0 || c.ts !== all[i - 1]!.ts);
    return unique.slice(-req.limit);
  }
}
